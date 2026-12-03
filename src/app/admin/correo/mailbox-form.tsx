"use client";

import { useActionState, useState } from "react";
import { type Signature, signatureHtml } from "@/lib/webmail-format";
import { saveMailbox } from "./actions";

type Mailbox = { id: string; address: string; display_name: string; signature: Signature };

const FIELDS: [keyof Signature, string, string][] = [
  ["name", "Nombre", "Justo Goncalves"],
  ["role", "Cargo", "Fundador"],
  ["org", "Organización", "MY PATH"],
  ["phone", "Teléfono", "+54 9 11 1234 5678"],
  ["email", "Mail", "nombre@mypathia.com"],
  ["web", "Web", "www.mypathia.app"],
  ["linkedin", "LinkedIn", "linkedin.com/in/…"],
];

// Datos de la casilla y firma, con vista previa en vivo de cómo llega el mail
export function MailboxForm({ mailbox }: { mailbox: Mailbox | null }) {
  const [state, action, pending] = useActionState(saveMailbox, undefined);
  const [sig, setSig] = useState<Signature>(mailbox?.signature ?? { org: "MY PATH", web: "www.mypathia.app" });
  const input = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-celeste";
  const preview = signatureHtml(sig);

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="font-display text-lg font-bold">Casilla</h2>
          <p className="mt-0.5 text-sm text-muted">La dirección que recibe y desde la que se envía. El dominio tiene que estar verificado en Resend.</p>
          {mailbox ? <input type="hidden" name="id" value={mailbox.id} /> : null}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Dirección</span>
              <input name="address" type="email" required defaultValue={mailbox?.address ?? ""} placeholder="nombre@mypathia.com" className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Nombre que ve el destinatario</span>
              <input name="display_name" required defaultValue={mailbox?.display_name ?? ""} placeholder="Justo Goncalves" className={input} />
            </label>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="font-display text-lg font-bold">Firma</h2>
          <p className="mt-0.5 text-sm text-muted">Se agrega al final de cada mail (se puede quitar al redactar). Dejá vacío lo que no quieras mostrar.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {FIELDS.map(([k, label, ph]) => (
              <label key={k} className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{label}</span>
                <input name={`sig_${k}`} value={sig[k] ?? ""} placeholder={ph} onChange={(e) => setSig({ ...sig, [k]: e.target.value })} className={input} />
              </label>
            ))}
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="flex justify-between font-medium">Nota al pie (opcional)<span className="text-xs font-normal text-muted">{(sig.note ?? "").length}/1500</span></span>
              <textarea name="sig_note" rows={4} maxLength={1500} value={sig.note ?? ""} placeholder="Este mensaje es confidencial…" onChange={(e) => setSig({ ...sig, note: e.target.value })} className={input} />
            </label>
          </div>
        </section>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className="rounded-lg bg-opulent px-5 py-2.5 font-display text-sm font-semibold text-white hover:bg-opulent/90 disabled:opacity-50">
            {pending ? "Guardando…" : mailbox ? "Guardar cambios" : "Crear casilla"}
          </button>
          {state ? <span role="status" className={`text-sm ${state.ok ? "text-ok" : "text-[#a3204f]"}`}>{state.ok ? state.message : state.error}</span> : null}
        </div>
      </div>
      <section className="h-fit rounded-2xl border border-line bg-surface p-6 xl:sticky xl:top-6">
        <h2 className="font-display text-lg font-bold">Así se ve</h2>
        <div className="mt-4 rounded-xl border border-line bg-white p-5 text-[14px] text-[#1f2a2e]">
          <p>Hola, ¿cómo estás?</p>
          <p className="mt-3">Te escribo para…</p>
          {preview ? (
            // La firma se arma con los datos escapados (signatureHtml)
            <div dangerouslySetInnerHTML={{ __html: preview }} />
          ) : (
            <p className="mt-5 text-sm text-muted">Completá el nombre para ver la firma.</p>
          )}
        </div>
      </section>
    </form>
  );
}

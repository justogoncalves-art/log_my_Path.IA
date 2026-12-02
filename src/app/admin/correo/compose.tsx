"use client";

import { createClient } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/icon";
import { prepareUploads, sendMail } from "./actions";

type Mode = "nuevo" | "responder" | "todos" | "reenviar";
type Upload = { key: string; file: File; status: "subiendo" | "listo" | "error"; path?: string };

const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const MAX_TOTAL = 35 * 1024 * 1024;

function storage() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from("mail");
}

// Editor de mails: destinatarios, asunto, texto, adjuntos (se suben directo al bucket privado) y firma.
// El borrador queda guardado en este navegador hasta que se envía.
export function Compose({ mode, replyTo, defaults, signature, quote, forward, back }: {
  mode: Mode;
  replyTo: string | null;
  defaults: { to: string; cc: string; subject: string };
  signature: string;
  quote: { who: string; at: string; text: string } | null;
  forward: { id: string; filename: string; size: number }[];
  back: string;
}) {
  const router = useRouter();
  const draftKey = `mp-mail-draft:${mode}:${replyTo ?? "nuevo"}`;
  const [to, setTo] = useState(defaults.to);
  const [cc, setCc] = useState(defaults.cc);
  const [showCc, setShowCc] = useState(!!defaults.cc);
  const [subject, setSubject] = useState(defaults.subject);
  const [body, setBody] = useState("");
  const [withSig, setWithSig] = useState(!!signature);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [fwd, setFwd] = useState<string[]>(forward.map((f) => f.id));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Borrador guardado en este navegador: se ofrece recuperarlo; después se va guardando solo
  const savedRaw = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return localStorage.getItem(draftKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [draftUsed, setDraftUsed] = useState(false);
  const saved = (() => {
    try {
      return savedRaw ? (JSON.parse(savedRaw) as { body?: string; to?: string; cc?: string; subject?: string }) : null;
    } catch {
      return null;
    }
  })();
  function restoreDraft() {
    if (!saved?.body) return;
    setBody(saved.body);
    if (saved.to) setTo(saved.to);
    if (saved.cc) {
      setCc(saved.cc);
      setShowCc(true);
    }
    if (saved.subject) setSubject(saved.subject);
    setDraftUsed(true);
    bodyRef.current?.focus();
  }
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (body.trim()) localStorage.setItem(draftKey, JSON.stringify({ body, to, cc, subject }));
      } catch {
        // ignorar
      }
    }, 600);
    return () => clearTimeout(id);
  }, [body, to, cc, subject, draftKey]);

  const total = uploads.reduce((a, u) => a + u.file.size, 0) + forward.filter((f) => fwd.includes(f.id)).reduce((a, f) => a + f.size, 0);
  const uploading = uploads.some((u) => u.status === "subiendo");

  async function addFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    if (total + files.reduce((a, f) => a + f.size, 0) > MAX_TOTAL) {
      setError("Los adjuntos superan 35 MB en total. Para archivos más grandes, mandá un link.");
      return;
    }
    setError(null);
    const items: Upload[] = files.map((file) => ({ key: crypto.randomUUID(), file, status: "subiendo" }));
    setUploads((u) => [...u, ...items]);
    const prep = await prepareUploads(files.map((f) => ({ name: f.name, size: f.size })));
    if (!prep.ok) {
      setError(prep.error);
      setUploads((u) => u.map((x) => (items.some((i) => i.key === x.key) ? { ...x, status: "error" } : x)));
      return;
    }
    const bucket = storage();
    await Promise.all(
      items.map(async (item, i) => {
        const { path, token } = prep.uploads[i];
        const { error: e } = await bucket.uploadToSignedUrl(path, token, item.file, { contentType: item.file.type || "application/octet-stream" });
        setUploads((u) => u.map((x) => (x.key === item.key ? { ...x, status: e ? "error" : "listo", path } : x)));
      }),
    );
  }

  function send() {
    setError(null);
    start(async () => {
      const r = await sendMail({
        to, cc: showCc ? cc : "", subject, body, replyTo, mode, includeSignature: withSig,
        uploads: uploads.filter((u) => u.status === "listo" && u.path).map((u) => ({ path: u.path!, filename: u.file.name, size: u.file.size, type: u.file.type })),
        forwardAttachments: fwd,
      });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignorar
      }
      router.push(back);
      router.refresh();
    });
  }

  const field = "w-full bg-transparent py-2.5 text-sm outline-none";
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {saved?.body && !draftUsed && !body ? (
          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-celeste/10 px-5 py-2.5 text-sm">
            Tenés un borrador guardado de este mail.
            <button type="button" onClick={restoreDraft} className="font-semibold text-opulent underline">
              Recuperar borrador
            </button>
          </div>
        ) : null}
        <div className="divide-y divide-line px-5">
          <label className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-sm text-muted">Para</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="nombre@dominio.com, otro@dominio.com" className={field} autoFocus={mode === "nuevo" || mode === "reenviar"} />
            {!showCc ? (
              <button type="button" onClick={() => setShowCc(true)} className="shrink-0 text-sm text-muted hover:text-ink">
                Cc
              </button>
            ) : null}
          </label>
          {showCc ? (
            <label className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-sm text-muted">Cc</span>
              <input value={cc} onChange={(e) => setCc(e.target.value)} className={field} />
            </label>
          ) : null}
          <label className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-sm text-muted">Asunto</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className={`${field} font-medium`} />
          </label>
        </div>
        <textarea
          ref={bodyRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={14}
          autoFocus={mode === "responder" || mode === "todos"}
          placeholder="Escribí tu mensaje…"
          className="block min-h-72 w-full resize-y border-t border-line bg-white px-5 py-4 text-[15px] leading-relaxed outline-none"
        />
        {withSig && signature ? (
          <div className="border-t border-dashed border-line bg-white px-5 pb-4">
            {/* Firma armada en el servidor con los datos escapados */}
            <div dangerouslySetInnerHTML={{ __html: signature }} />
          </div>
        ) : null}
        {quote ? (
          <details className="border-t border-line bg-oat/40 px-5 py-3 text-sm">
            <summary className="cursor-pointer text-muted">
              {mode === "reenviar" ? "Se incluye el mensaje original" : "Se incluye el mensaje al que respondés"} · {quote.who}
            </summary>
            <p className="mt-2 whitespace-pre-wrap border-l-2 border-line pl-3 text-muted">{quote.text || "(sin texto)"}</p>
          </details>
        ) : null}
        {uploads.length || forward.length ? (
          <ul className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
            {forward.map((f) => (
              <li key={f.id}>
                <label className="inline-flex items-center gap-2 rounded-lg border border-line bg-oat/60 px-3 py-1.5 text-sm">
                  <input type="checkbox" checked={fwd.includes(f.id)} onChange={(e) => setFwd(e.target.checked ? [...fwd, f.id] : fwd.filter((x) => x !== f.id))} />
                  <Icon name="clip" size={14} className="text-muted" />
                  <span className="max-w-56 truncate">{f.filename}</span>
                  <span className="text-xs text-muted">{fmtSize(f.size)}</span>
                </label>
              </li>
            ))}
            {uploads.map((u) => (
              <li key={u.key} className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${u.status === "error" ? "border-[#e5487a]/50 bg-[#e5487a]/5" : "border-line bg-oat/60"}`}>
                <Icon name="clip" size={14} className="text-muted" />
                <span className="max-w-56 truncate">{u.file.name}</span>
                <span className="text-xs text-muted">{u.status === "subiendo" ? "subiendo…" : u.status === "error" ? "error" : fmtSize(u.file.size)}</span>
                <button type="button" onClick={() => setUploads(uploads.filter((x) => x.key !== u.key))} className="text-muted hover:text-ink" aria-label={`Quitar ${u.file.name}`}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={send}
            disabled={pending || uploading}
            className="inline-flex items-center gap-2 rounded-lg bg-opulent px-5 py-2.5 font-display text-sm font-semibold text-white hover:bg-opulent/90 disabled:opacity-50"
          >
            <Icon name="enviar" size={16} /> {pending ? "Enviando…" : uploading ? "Subiendo adjuntos…" : "Enviar"}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-oat">
            <Icon name="clip" size={16} /> Adjuntar
          </button>
          {signature ? (
            <label className="inline-flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={withSig} onChange={(e) => setWithSig(e.target.checked)} /> Firma
            </label>
          ) : null}
          <span className="ml-auto text-xs text-muted">{total ? `${fmtSize(total)} de 35 MB` : ""}</span>
          {error ? (
            <p role="alert" className="w-full text-sm text-[#a3204f]">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      <aside className="h-fit space-y-3 rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
        <p className="font-display text-base font-semibold text-ink">Consejos</p>
        <p>Separá varios destinatarios con coma. Podés escribir solo la dirección o «Nombre &lt;dirección&gt;».</p>
        <p>Los links (https://…) se convierten solos en enlaces.</p>
        <p>Adjuntos de hasta 35 MB en total. El borrador se guarda en este navegador hasta que lo envíes.</p>
      </aside>
    </div>
  );
}

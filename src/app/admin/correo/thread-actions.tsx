"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { blockSender, markThread, moveThread } from "./actions";

type Folder = "inbox" | "sent" | "archive" | "spam" | "trash";

// Barra de acciones de una conversación: responder, reenviar, mover, marcar y bloquear
export function ThreadActions({ threadId, folder, lastId, replyId, sender, backHref }: {
  threadId: string; folder: Folder; lastId: string; replyId: string; sender: string | null; backHref: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, leave = true) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) {
        setNote(r.error ?? "No se pudo");
        return;
      }
      setNote(r.message ?? null);
      if (leave) router.push(backHref);
      router.refresh();
    });

  const base = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-display text-sm disabled:opacity-50";
  const btn = `${base} border-line bg-surface hover:bg-oat`;
  const primary = `${base} border-opulent bg-opulent text-white hover:bg-opulent/90`;
  const move = (to: Folder) => run(() => moveThread(threadId, folder, to));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/admin/correo/redactar?re=${replyId}&modo=responder`} className={primary}>
        <Icon name="responder" size={16} /> Responder
      </Link>
      <Link href={`/admin/correo/redactar?re=${replyId}&modo=todos`} className={btn}>
        <Icon name="todos" size={16} /> A todos
      </Link>
      <Link href={`/admin/correo/redactar?re=${lastId}&modo=reenviar`} className={btn}>
        <Icon name="reenviar" size={16} /> Reenviar
      </Link>
      <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden />
      {folder === "inbox" ? (
        <button type="button" disabled={pending} onClick={() => move("archive")} className={btn} title="Archivar">
          <Icon name="archivar" size={16} /> Archivar
        </button>
      ) : null}
      {folder === "archive" || folder === "spam" || folder === "trash" ? (
        <button type="button" disabled={pending} onClick={() => move("inbox")} className={btn}>
          <Icon name="bandeja" size={16} /> {folder === "spam" ? "No es spam" : "Volver a Recibidos"}
        </button>
      ) : null}
      {folder === "inbox" ? (
        <button type="button" disabled={pending} onClick={() => move("spam")} className={btn}>
          <Icon name="alerta" size={16} /> Spam
        </button>
      ) : null}
      {folder !== "trash" ? (
        <button type="button" disabled={pending} onClick={() => move("trash")} className={btn}>
          <Icon name="papelera" size={16} /> Papelera
        </button>
      ) : null}
      {folder === "inbox" || folder === "archive" ? (
        <button type="button" disabled={pending} onClick={() => run(() => markThread(threadId, false))} className={btn}>
          <Icon name="sobre" size={16} /> No leído
        </button>
      ) : null}
      {sender ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`¿Bloquear a ${sender}? Lo que envíe va a ir directo a Spam.`)) run(() => blockSender(sender, true));
          }}
          className={`${btn} text-[#a3204f]`}
        >
          <Icon name="bloquear" size={16} /> Bloquear
        </button>
      ) : null}
      {note ? <span className="text-sm text-muted" role="status">{note}</span> : null}
    </div>
  );
}

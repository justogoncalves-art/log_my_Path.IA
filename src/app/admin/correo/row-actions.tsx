"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "@/components/icon";
import { moveMessage } from "./actions";

// Acciones rápidas en cada renglón de la bandeja: responder a todos y mandar a la papelera
export function RowActions({ id, canDelete, leaveTo }: { id: string; canDelete: boolean; leaveTo: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const btn = "inline-flex size-7 items-center justify-center rounded-md border border-line bg-surface text-muted shadow-sm hover:border-celeste hover:text-opulent disabled:opacity-50";
  return (
    <span className="absolute bottom-2 right-3 flex gap-1">
      <Link href={`/admin/correo/redactar?re=${id}&modo=todos`} title="Responder a todos" aria-label="Responder a todos" className={btn}>
        <Icon name="todos" size={14} />
      </Link>
      {canDelete ? (
        <button
          type="button"
          title="Borrar"
          aria-label="Borrar"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await moveMessage(id, "trash");
              if (r.ok && leaveTo) router.push(leaveTo);
              router.refresh();
            })
          }
          className={`${btn} hover:!border-[#e5487a] hover:!text-[#a3204f]`}
        >
          <Icon name="papelera" size={14} />
        </button>
      ) : null}
    </span>
  );
}

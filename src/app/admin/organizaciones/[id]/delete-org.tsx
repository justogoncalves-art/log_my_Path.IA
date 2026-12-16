"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteOrg, restoreOrg } from "@/app/admin/actions";
import { btnGhostCls, inputCls } from "@/app/admin/ui";

const norm = (s: string) => s.trim().toLowerCase();

// Botón rojo con confirmación: hay que escribir el nombre de la organización
export function DeleteOrg({ orgId, name, students }: { orgId: string; name: string; students: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const matches = norm(typed) === norm(name);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-danger/40 px-4 py-2 font-display text-sm font-medium text-danger hover:bg-danger/5"
      >
        <span aria-hidden>✕</span>
        Eliminar organización
      </button>
    );
  }

  return (
    <div role="dialog" aria-label="Eliminar organización" className="w-full rounded-xl border border-danger/40 bg-danger/5 p-4 md:max-w-md">
      <p className="font-display font-semibold text-danger">¿Eliminar {name}?</p>
      <p className="mt-1 text-sm text-muted">
        Desaparece del panel y {students ? `sus ${students} alumnos y docentes` : "sus personas"} dejan de poder entrar. Se cancelan los mails de
        bienvenida programados. No se borra ningún dato: se puede restaurar desde Organizaciones → Eliminadas.
      </p>
      <label className="mt-3 block text-sm">
        Escribí <strong>{name}</strong> para confirmar
        <input value={typed} onChange={(e) => setTyped(e.target.value)} className={`${inputCls} mt-1`} autoFocus autoComplete="off" />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!matches || pending}
          onClick={() =>
            start(async () => {
              const r = await deleteOrg(orgId, typed);
              if (r.ok) router.push("/admin/organizaciones");
              else setError(r.error);
            })
          }
          className="cursor-pointer rounded-lg bg-danger px-4 py-2 font-display text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Eliminando…" : "Eliminar"}
        </button>
        <button
          type="button"
          className={btnGhostCls}
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
        >
          Cancelar
        </button>
        {error ? (
          <p role="alert" className="w-full text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function RestoreOrg({ orgId }: { orgId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className={btnGhostCls}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await restoreOrg(orgId);
            if (!r.ok) setError(r.error);
          })
        }
      >
        {pending ? "Restaurando…" : "Restaurar"}
      </button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}

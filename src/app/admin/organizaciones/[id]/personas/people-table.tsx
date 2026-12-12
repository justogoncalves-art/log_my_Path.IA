"use client";

import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import {
  changeEmail,
  deletePerson,
  resetPassword,
  setMembershipActive,
  setPersonClasses,
  setPersonModules,
  temporaryPassword,
} from "@/app/admin/actions";
import { btnGhostCls, inputCls, Result, useAction } from "@/app/admin/ui";
import type { PeopleSort, PersonRow } from "@/lib/admin-data";

type Opt = { id: string; name: string };

const ROLE: Record<PersonRow["role"], string> = { alumno: "Alumno", docente: "Docente", coordinador: "Coordinador", profesional: "Profesional" };

function status(p: PersonRow) {
  if (p.deleted) return { label: "Eliminado", cls: "bg-danger/10 text-danger" };
  if (!p.membership_active) return { label: "De baja", cls: "bg-line text-muted" };
  if (!p.has_account) return { label: "Sin acceso aún", cls: "bg-[#c98a1b]/15 text-[#7a5310]" };
  if (p.must_change_password) return { label: "No ingresó", cls: "bg-celeste/15 text-opulent" };
  return { label: "Activo", cls: "bg-ok/15 text-ok" };
}

// Avance del alumno en sus programas
function Progress({ p }: { p: PersonRow }) {
  if (!p.progress) return <span className="text-muted">—</span>;
  const { pct, completed, total } = p.progress;
  return (
    <span className="flex items-center gap-2" title={`${completed} de ${total} capítulos`}>
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line" aria-hidden>
        <span className={`block h-full rounded-full ${pct >= 100 ? "bg-ok" : "bg-opulent"}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="font-display font-semibold tabular-nums">{pct} %</span>
    </span>
  );
}

// Reporte: ✓ listo · ⌛ en proceso del programa · ✗ no comenzó
const REPORT = {
  reporte: { icon: "✓", label: "Reporte generado", cls: "bg-ok/15 text-ok" },
  en_proceso: { icon: "⌛", label: "En proceso del programa", cls: "bg-[#c98a1b]/15 text-[#7a5310]" },
  sin_comenzar: { icon: "✗", label: "No comenzó el programa", cls: "bg-[#e5487a]/12 text-[#c2185b]" },
} as const;

function ReportStatus({ p }: { p: PersonRow }) {
  if (!p.progress) return <span className="text-muted">—</span>;
  const r = REPORT[p.progress.status];
  return (
    <span title={r.label} aria-label={r.label} className={`inline-flex size-7 items-center justify-center rounded-full text-sm font-bold ${r.cls}`}>
      {r.icon}
    </span>
  );
}

function lastSeen(v: string | null) {
  if (!v) return "—";
  return new Date(v).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

// Columnas ordenables: los números y fechas empiezan de mayor a menor; los textos, de la A a la Z
const COLS: { key: PeopleSort["key"]; label: string; first: PeopleSort["dir"] }[] = [
  { key: "persona", label: "Persona", first: "asc" },
  { key: "tipo", label: "Tipo", first: "asc" },
  { key: "clase", label: "Clase", first: "asc" },
  { key: "estado", label: "Estado", first: "asc" },
  { key: "avance", label: "Avance", first: "desc" },
  { key: "reporte", label: "Reporte", first: "desc" },
  { key: "conexion", label: "Última conexión", first: "desc" },
];

function SortHeader({ col, sort, baseQuery }: { col: (typeof COLS)[number]; sort?: PeopleSort; baseQuery: string }) {
  const active = sort?.key === col.key;
  const next = active ? (sort.dir === "asc" ? "desc" : "asc") : col.first;
  const u = new URLSearchParams(baseQuery);
  u.set("orden", col.key);
  u.set("dir", next);
  const arrow = active ? (sort.dir === "asc" ? "↑" : "↓") : "↕";
  return (
    <th className="border-b border-line px-4 py-3 font-semibold" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link
        href={`?${u.toString()}`}
        scroll={false}
        className={`group inline-flex items-center gap-1 hover:text-ink ${active ? "text-ink" : ""}`}
        title={`Ordenar por ${col.label.toLowerCase()}`}
      >
        {col.label}
        <span aria-hidden className={active ? "text-opulent" : "opacity-40 group-hover:opacity-80"}>
          {arrow}
        </span>
      </Link>
    </th>
  );
}

export function PeopleTable({
  orgId,
  rows,
  classes,
  modules,
  sort,
  baseQuery,
}: {
  orgId: string;
  rows: PersonRow[];
  classes: Opt[];
  modules: Opt[];
  sort?: PeopleSort;
  baseQuery: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length) return <p className="rounded-xl border border-line bg-surface p-5 text-muted">No hay personas con ese filtro.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[980px] border-collapse text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            {COLS.map((c) => (
              <SortHeader key={c.key} col={c} sort={sort} baseQuery={baseQuery} />
            ))}
            <th className="border-b border-line px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const s = status(p);
            const isOpen = open === p.person_id;
            return (
              <Fragment key={p.person_id}>
                <tr className={isOpen ? "bg-oat/60" : undefined}>
                  <td className="border-b border-line/60 px-4 py-3">
                    <span className="font-semibold">
                      {p.last_name}, {p.first_name}
                    </span>
                    <span className="block text-xs text-muted">{p.email}</span>
                  </td>
                  <td className="border-b border-line/60 px-4 py-3">{ROLE[p.role]}</td>
                  <td className="border-b border-line/60 px-4 py-3">{p.role === "docente" ? p.teacher_classes ?? "—" : p.class_name ?? "—"}</td>
                  <td className="border-b border-line/60 px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
                  </td>
                  <td className="border-b border-line/60 px-4 py-3">
                    <Progress p={p} />
                  </td>
                  <td className="border-b border-line/60 px-4 py-3">
                    <ReportStatus p={p} />
                  </td>
                  <td className="border-b border-line/60 px-4 py-3 text-muted">{lastSeen(p.last_seen)}</td>
                  <td className="border-b border-line/60 px-4 py-3 text-right">
                    <button className={btnGhostCls} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.person_id)}>
                      {isOpen ? "Cerrar" : "Acciones"}
                    </button>
                  </td>
                </tr>
                {isOpen ? (
                  <tr>
                    <td colSpan={8} className="border-b border-line bg-oat/40 px-4 py-4">
                      <PersonActions orgId={orgId} p={p} classes={classes} modules={modules} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PersonActions({ orgId, p, classes, modules }: { orgId: string; p: PersonRow; classes: Opt[]; modules: Opt[] }) {
  const a = useAction();
  const currentClasses =
    p.role === "docente"
      ? classes.filter((c) => (p.teacher_classes ?? "").split(", ").includes(c.name)).map((c) => c.id)
      : p.class_id
        ? [p.class_id]
        : [];
  const [cls, setCls] = useState<string[]>(currentClasses);
  const [mods, setMods] = useState<string[]>(p.modules);
  const [email, setEmail] = useState(p.email);
  // Contraseña temporal: se muestra una sola vez y no se guarda en ningún lado
  const [temp, setTemp] = useState<{ password: string; email: string } | { error: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [tempPending, startTemp] = useTransition();

  return (
    <div className="grid gap-5 md:grid-cols-3">
      {p.role === "alumno" || p.role === "docente" ? (
        <div>
          <p className="font-display text-sm font-medium">{p.role === "alumno" ? "Mover de clase" : "Clases del docente"}</p>
          {p.role === "alumno" ? (
            <select value={cls[0] ?? ""} onChange={(e) => setCls([e.target.value])} className={`${inputCls} mt-2`}>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {classes.map((c) => (
                <label key={c.id} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={cls.includes(c.id)}
                    onChange={(e) => setCls((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          )}
          <button className={`${btnGhostCls} mt-2`} disabled={a.pending} onClick={() => a.run(() => setPersonClasses(p.person_id, orgId, cls))}>
            Guardar clase
          </button>
        </div>
      ) : null}

      <div>
        <p className="font-display text-sm font-medium">Módulos extra para esta persona</p>
        <p className="text-xs text-muted">Además de los de su clase.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {modules.map((m) => (
            <label key={m.id} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={mods.includes(m.id)}
                onChange={(e) => setMods((s) => (e.target.checked ? [...s, m.id] : s.filter((x) => x !== m.id)))}
              />
              {m.name}
            </label>
          ))}
        </div>
        <button className={`${btnGhostCls} mt-2`} disabled={a.pending} onClick={() => a.run(() => setPersonModules(p.person_id, orgId, mods))}>
          Guardar módulos
        </button>
      </div>

      <div>
        <p className="font-display text-sm font-medium">Mail</p>
        <p className="text-xs text-muted">Solo el admin lo cambia. También cambia el mail de ingreso.</p>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputCls} mt-2`} />
        <button
          className={`${btnGhostCls} mt-2`}
          disabled={a.pending || email.trim().toLowerCase() === p.email}
          onClick={() => a.run(() => changeEmail(p.person_id, email), `¿Cambiar el mail de ${p.first_name} a ${email}?`)}
        >
          Cambiar mail
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 md:col-span-3">
        {!p.deleted ? (
          <button
            className={btnGhostCls}
            disabled={a.pending}
            onClick={() => a.run(() => resetPassword(p.person_id), `¿Generar una contraseña nueva para ${p.first_name} y mandársela por mail?`)}
          >
            {p.has_account ? "Nueva contraseña por mail" : "Crear acceso y mandar por mail"}
          </button>
        ) : null}
        {!p.deleted ? (
          <button
            className={btnGhostCls}
            disabled={tempPending}
            onClick={() => {
              if (!window.confirm(`¿Generar una contraseña nueva para ${p.first_name} y verla en pantalla? La que tenga ahora deja de servir.`)) return;
              setCopied(false);
              startTemp(async () => {
                const r = await temporaryPassword(p.person_id);
                setTemp(r.ok ? { password: r.password, email: r.email } : { error: r.error });
              });
            }}
          >
            {tempPending ? "Generando…" : "Generar contraseña y mostrarla"}
          </button>
        ) : null}
        {temp && "password" in temp ? (
          <div role="status" className="flex w-full flex-wrap items-center gap-3 rounded-lg border border-celeste/40 bg-celeste/10 px-4 py-3">
            <span className="text-sm">
              Usuario: <strong>{temp.email}</strong> · Contraseña: <code className="rounded bg-surface px-2 py-0.5 font-mono text-base font-semibold tracking-wider">{temp.password}</code>
            </span>
            <button
              className={btnGhostCls}
              onClick={async () => {
                await navigator.clipboard.writeText(temp.password).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Copiada" : "Copiar"}
            </button>
            <button className={btnGhostCls} onClick={() => setTemp(null)}>
              Ocultar
            </button>
            <span className="w-full text-xs text-muted">Se muestra una sola vez y no queda guardada. Al ingresar, la persona tiene que elegir una propia.</span>
          </div>
        ) : temp && "error" in temp ? (
          <p role="alert" className="w-full text-sm text-danger">{temp.error}</p>
        ) : null}
        {!p.deleted ? (
          <button
            className={btnGhostCls}
            disabled={a.pending}
            onClick={() =>
              a.run(
                () => setMembershipActive(p.person_id, orgId, !p.membership_active),
                p.membership_active ? `¿Dar de baja a ${p.first_name} en esta organización? Sus datos se conservan.` : undefined,
              )
            }
          >
            {p.membership_active ? "Dar de baja" : "Reactivar"}
          </button>
        ) : null}
        <button
          className={`${btnGhostCls} ${p.deleted ? "" : "border-danger/40 text-danger"}`}
          disabled={a.pending}
          onClick={() =>
            a.run(
              () => deletePerson(p.person_id, p.deleted),
              p.deleted ? undefined : `¿Eliminar a ${p.first_name} ${p.last_name}? Pierde el acceso a toda la plataforma.`,
            )
          }
        >
          {p.deleted ? "Restaurar" : "Eliminar"}
        </button>
        {a.pending ? <span className="text-sm text-muted">Guardando…</span> : <Result result={a.result} />}
      </div>
    </div>
  );
}

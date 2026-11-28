import { Icon } from "@/components/icon";
import { RIASEC_NAMES } from "@/lib/i18n-campus";
import type { Lang } from "@/lib/i18n";

// Piezas visuales de Campus para docentes: colores por tipo RIASEC, avatar, encabezado de clase y medidores.

export const RIASEC_ORDER = ["R", "I", "A", "S", "E", "C"] as const;
// Un color por tipo (texto y fondo suave), legibles sobre fondo claro
export const RIASEC_TONE: Record<string, { dot: string; chip: string; text: string }> = {
  R: { dot: "bg-[#b4622a]", chip: "bg-[#b4622a]/12 text-[#8a4a1f]", text: "text-[#8a4a1f]" },
  I: { dot: "bg-[#399ab8]", chip: "bg-[#399ab8]/12 text-[#1f6a82]", text: "text-[#1f6a82]" },
  A: { dot: "bg-[#9a4f9a]", chip: "bg-[#9a4f9a]/12 text-[#763b76]", text: "text-[#763b76]" },
  S: { dot: "bg-[#3e9b7a]", chip: "bg-[#3e9b7a]/12 text-[#2b6f57]", text: "text-[#2b6f57]" },
  E: { dot: "bg-[#c98a1b]", chip: "bg-[#c98a1b]/14 text-[#7a5310]", text: "text-[#7a5310]" },
  C: { dot: "bg-[#56688a]", chip: "bg-[#56688a]/12 text-[#3d4b66]", text: "text-[#3d4b66]" },
};

// Código Holland con cada letra de su color (el nombre completo al pasar el mouse)
export function RiasecCode({ code, lang, size = "sm", onDark = false }: { code: string; lang: Lang; size?: "sm" | "lg"; onDark?: boolean }) {
  const names = RIASEC_NAMES[lang];
  return (
    <span className="inline-flex gap-1" title={code.split("").map((l) => names[l]).join(" · ")}>
      {code.split("").map((l, i) => (
        <span
          key={i}
          className={`inline-flex items-center justify-center rounded-md font-mono font-bold ${onDark ? `bg-white ${RIASEC_TONE[l]?.text ?? ""}` : (RIASEC_TONE[l]?.chip ?? "bg-line")} ${
            size === "lg" ? "size-11 text-xl" : "size-6 text-xs"
          }`}
        >
          {l}
        </span>
      ))}
    </span>
  );
}

export function Avatar({ first, last, size = "sm" }: { first: string; last: string; size?: "sm" | "lg" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold ${
        size === "lg" ? "size-14 bg-white/15 text-lg text-white" : "size-8 bg-opulent/10 text-xs text-opulent"
      }`}
    >
      {first.slice(0, 1)}
      {last.slice(0, 1)}
    </span>
  );
}

// Encabezado de las pantallas por clase: ícono, título, bajada y selector a la derecha
export function CampusHero({ icon, eyebrow, title, lead, aside, children }: {
  icon: string; eyebrow: string; title: string; lead?: string; aside?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6 md:p-7">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-start gap-4">
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-opulent text-white">
            <Icon name={icon} size={24} />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="mt-1 font-display text-3xl font-bold text-balance md:text-4xl">{title}</h1>
            {lead ? <p className="mt-1 text-muted">{lead}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  );
}

// Medidor "n de total" con barra
export function Meter({ icon, label, n, total, tone = "bg-opulent" }: { icon: string; label: string; n: number; total: number; tone?: string }) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return (
    <div className="rounded-xl bg-oat/60 px-4 py-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Icon name={icon} size={16} className="shrink-0 text-muted" />
          {label}
        </span>
        <span className="font-display font-bold tabular-nums">
          {n}
          <span className="text-xs font-normal text-muted">/{total}</span>
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// Reparto RIASEC: barra apilada con un color por tipo y leyenda con cantidades
export function RiasecMix({ counts, lang }: { counts: Record<string, number>; lang: Lang }) {
  const names = RIASEC_NAMES[lang];
  const total = RIASEC_ORDER.reduce((a, l) => a + (counts[l] ?? 0), 0);
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-line" role="img" aria-label={RIASEC_ORDER.map((l) => `${names[l]}: ${counts[l] ?? 0}`).join(", ")}>
        {total
          ? RIASEC_ORDER.map((l) => (counts[l] ? <span key={l} className={RIASEC_TONE[l].dot} style={{ width: `${(counts[l] / total) * 100}%` }} /> : null))
          : null}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
        {RIASEC_ORDER.map((l) => (
          <li key={l} className="flex items-center gap-2">
            <span className={`size-2.5 shrink-0 rounded-full ${RIASEC_TONE[l].dot}`} />
            <span className="min-w-0 truncate">
              {l} · {names[l]}
            </span>
            <span className="ml-auto font-display font-semibold tabular-nums">{counts[l] ?? 0}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

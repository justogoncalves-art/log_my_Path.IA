import Link from "next/link";
import { Icon } from "@/components/icon";

// Barra única del correo: título | Correo · Calendario | carpetas | Redactar · Firma (todo en una línea)
export type BarFolder = { key: string; label: string; icon: string; href: string; count: number; active: boolean };

const pill = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 font-display text-sm transition-colors ${active ? "bg-opulent text-white shadow-sm" : "text-ink hover:bg-surface"}`;
const Sep = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />;

export function MailBar({ address, section, folders = [] }: { address: string; section: "mail" | "cal"; folders?: BarFolder[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
      <h1 className="mr-2 flex min-w-0 items-center gap-2 font-display text-xl font-bold">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-opulent text-white">
          <Icon name={section === "cal" ? "calendario" : "mail"} size={18} />
        </span>
        {section === "cal" ? "Calendario" : "Correo"}
        <span className="font-normal text-line">|</span>
        <span className="truncate text-base font-normal text-muted">{address}</span>
      </h1>
      <Sep />
      <nav aria-label="Secciones" className="flex items-center gap-1">
        <Link href="/admin/correo" aria-current={section === "mail" ? "page" : undefined} className={pill(section === "mail")}>
          <Icon name="mail" size={16} /> Correo
        </Link>
        <Link href="/admin/correo/calendario" aria-current={section === "cal" ? "page" : undefined} className={pill(section === "cal")}>
          <Icon name="calendario" size={16} /> Calendario
        </Link>
      </nav>
      {folders.length ? (
        <>
          <Sep />
          <nav aria-label="Carpetas" className="flex items-center gap-1 overflow-x-auto">
            {folders.map((f) => (
              <Link key={f.key} href={f.href} aria-current={f.active ? "page" : undefined} className={pill(f.active)}>
                <Icon name={f.icon} size={16} />
                {f.label}
                {f.count ? (
                  <span className={`rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums ${f.active ? "bg-white/20" : "bg-celeste/15 text-opulent"}`}>{f.count}</span>
                ) : null}
              </Link>
            ))}
          </nav>
        </>
      ) : null}
      <Sep />
      <div className="flex items-center gap-1.5">
        <Link href="/admin/correo/redactar" className="inline-flex items-center gap-2 rounded-lg bg-opulent px-3.5 py-1.5 font-display text-sm font-semibold text-white shadow-sm hover:bg-opulent/90">
          <Icon name="lapiz" size={16} /> Redactar
        </Link>
        <Link href="/admin/correo/firma" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 font-display text-sm hover:bg-oat">
          Firma
        </Link>
      </div>
    </div>
  );
}

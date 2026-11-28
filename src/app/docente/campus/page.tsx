import Image from "next/image";
import Link from "next/link";
import { CampusShell } from "@/app/m/campus/shell";
import { Icon } from "@/components/icon";
import { getDict } from "@/lib/i18n";
import { campusText } from "@/lib/i18n-campus";
import { requireStaff } from "../access";

type Tile = { href: string; title: string; body: string; img: string; icon: string };

// Campus para docentes y coordinadores: 4 bloques en dos grupos (catálogo y clase)
export default async function StaffCampusHome() {
  const [{ me }, { t, lang }] = await Promise.all([requireStaff("campus"), getDict()]);
  const c = campusText(lang);
  const groups: [string, string, Tile[]][] = [
    [
      c.explore,
      "brujula",
      [
        { href: "/m/campus/universidades", title: c.cardUnisTitle, body: c.cardUnisBody, img: "/img/campus/uni-03.jpg", icon: "orgs" },
        { href: "/m/campus/carreras", title: c.cardProgramsTitle, body: c.cardProgramsBody, img: "/img/campus/uni-09.jpg", icon: "libro" },
      ],
    ],
    [
      c.followUp,
      "personas",
      [
        { href: "/docente/campus/alumnos", title: c.tileStudents, body: c.tileStudentsBody, img: "/img/campus/students.jpg", icon: "personas" },
        { href: "/docente/campus/clase", title: c.tileClass, body: c.tileClassBody, img: "/img/campus/study-group.jpg", icon: "grafico" },
      ],
    ],
  ];
  return (
    <CampusShell me={me} t={t} lang={lang} section="home">
      <div className="flex items-start gap-4">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-opulent text-white">
          <Icon name="campus" size={24} />
        </span>
        <div>
          <p className="eyebrow">{c.staffEyebrow}</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-balance md:text-5xl">{c.staffTitle}</h1>
          <p className="mt-2 max-w-2xl text-muted">{c.staffLead}</p>
        </div>
      </div>
      <div className="mt-8 grid gap-8 xl:grid-cols-2">
        {groups.map(([label, icon, tiles], g) => (
          <section key={label}>
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-wide text-muted">
              <Icon name={icon} size={16} />
              {label}
            </h2>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              {tiles.map((k, i) => (
                <Link
                  key={k.href}
                  href={k.href}
                  className="group relative h-64 overflow-hidden rounded-2xl mp-fade-up xl:h-80"
                  style={{ animationDelay: `${0.04 + (g * 2 + i) * 0.05}s` }}
                >
                  <Image src={k.img} alt="" fill priority={g === 0} sizes="(min-width: 1280px) 25vw, (min-width: 768px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none" />
                  <span className="absolute inset-0 bg-gradient-to-t from-opulent via-opulent/55 to-opulent/5" />
                  <span className="absolute left-5 top-5 inline-flex size-10 items-center justify-center rounded-xl bg-white/90 text-opulent shadow-sm">
                    <Icon name={k.icon} size={20} />
                  </span>
                  <span className="absolute inset-x-5 bottom-5 text-white">
                    <span className="block font-display text-2xl font-bold leading-tight">{k.title}</span>
                    <span className="mt-1.5 block text-sm text-white/85">{k.body}</span>
                    <span className="mt-3 inline-flex items-center gap-1 font-display text-sm font-semibold text-celeste transition-transform group-hover:translate-x-1">
                      {c.open} →
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </CampusShell>
  );
}

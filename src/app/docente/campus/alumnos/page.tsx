import Link from "next/link";
import { CampusShell } from "@/app/m/campus/shell";
import { Icon } from "@/components/icon";
import { staffCampusStudents } from "@/lib/campus";
import { getDict } from "@/lib/i18n";
import { campusText } from "@/lib/i18n-campus";
import { requireStaff } from "../../access";
import { UrlSelect } from "../../mento/picker";
import { pickClass } from "../class-picker";
import { Avatar, CampusHero, Meter, RiasecCode } from "../ui";

const FILTERS = ["todos", "perfil", "sin-perfil", "favoritos"] as const;
type Filter = (typeof FILTERS)[number];

// Alumnos de la clase: código RIASEC y favoritos; clic para ver la ficha
export default async function StaffCampusStudents({ searchParams }: { searchParams: Promise<{ clase?: string; q?: string; f?: string }> }) {
  const [{ me }, { t, lang }, sp] = await Promise.all([requireStaff("campus"), getDict(), searchParams]);
  const c = campusText(lang);
  const { classes, klass } = await pickClass(sp.clase);
  const students = klass ? await staffCampusStudents(klass.class_id) : [];
  const fmt = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" });

  const favs = (s: (typeof students)[number]) => s.favorite_programs + s.favorite_universities;
  const test: Record<Filter, (s: (typeof students)[number]) => boolean> = {
    todos: () => true,
    perfil: (s) => !!s.holland,
    "sin-perfil": (s) => !s.holland,
    favoritos: (s) => favs(s) > 0,
  };
  const label: Record<Filter, string> = { todos: c.filterAll, perfil: c.filterProfile, "sin-perfil": c.filterNoProfile, favoritos: c.filterFavs };
  const filter: Filter = FILTERS.includes(sp.f as Filter) ? (sp.f as Filter) : "todos";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 80);
  const rows = students.filter(test[filter]).filter((s) => !q || `${s.first_name} ${s.last_name}`.toLowerCase().includes(q));
  const withProfile = students.filter(test.perfil).length;
  const withFavs = students.filter(test.favoritos).length;
  const totalFavs = students.reduce((a, s) => a + favs(s), 0);
  const href = (f: Filter) => `?${new URLSearchParams({ ...(klass ? { clase: klass.class_id } : {}), ...(q ? { q } : {}), ...(f !== "todos" ? { f } : {}) })}`;

  return (
    <CampusShell me={me} t={t} lang={lang} section="alumnos">
      <CampusHero
        icon="personas"
        eyebrow={c.staffEyebrow}
        title={c.tileStudents}
        lead={klass ? `${klass.class_name} · ${klass.organization_name}` : c.tileStudentsBody}
        aside={
          klass ? (
            <UrlSelect name="clase" label={c.klass} value={klass.class_id} reset={["f", "q"]} options={classes.map((k) => ({ value: k.class_id, label: `${k.class_name} · ${k.organization_name} (${k.students})` }))} />
          ) : null
        }
      >
        {klass ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Meter icon="brujula" label={c.withProfileShort} n={withProfile} total={students.length} tone="bg-celeste" />
            <Meter icon="corazon" label={c.withFavsShort} n={withFavs} total={students.length} tone="bg-[#e5487a]/80" />
            <div className="flex items-center justify-between rounded-xl bg-oat/60 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <Icon name="corazon" size={16} className="shrink-0 text-muted" />
                {c.favTotal}
              </span>
              <span className="font-display text-2xl font-bold tabular-nums">{totalFavs}</span>
            </div>
          </div>
        ) : null}
      </CampusHero>

      {!klass ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface p-6 text-muted">{c.noClasses}</p>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
            <form className="min-w-56 flex-1">
              <input type="hidden" name="clase" value={klass.class_id} />
              {filter !== "todos" ? <input type="hidden" name="f" value={filter} /> : null}
              <input
                name="q"
                defaultValue={sp.q ?? ""}
                placeholder={c.searchStudent}
                aria-label={c.searchStudent}
                className="w-full rounded-lg border border-line bg-oat/60 px-3 py-2 text-sm outline-none focus:border-celeste"
              />
            </form>
            <nav className="flex flex-wrap gap-1.5" aria-label={c.colStudent}>
              {FILTERS.map((f) => (
                <Link
                  key={f}
                  href={href(f)}
                  aria-current={filter === f ? "true" : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${filter === f ? "bg-opulent text-white" : "bg-oat text-ink hover:bg-line"}`}
                >
                  {label[f]} ({students.filter(test[f]).length})
                </Link>
              ))}
            </nav>
          </div>
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="px-5 py-3 font-medium">{c.colStudent}</th>
                    <th className="px-3 py-3 font-medium">{c.colCode}</th>
                    <th className="px-3 py-3 font-medium">{c.colFavPrograms}</th>
                    <th className="px-3 py-3 font-medium">{c.colFavUnis}</th>
                    <th className="px-3 py-3 font-medium">{c.colLastFav}</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const file = `/docente/campus/alumnos/${s.person_id}?clase=${klass.class_id}`;
                    return (
                      <tr key={s.person_id} className="border-t border-line/70 transition-colors hover:bg-celeste/5">
                        <td className="px-5 py-3">
                          <Link href={file} className="flex items-center gap-3 font-medium hover:text-opulent">
                            <Avatar first={s.first_name} last={s.last_name} />
                            <span>
                              {s.last_name}, {s.first_name}
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3">{s.holland ? <RiasecCode code={s.holland} lang={lang} /> : <span className="text-xs text-muted">{c.noProfile}</span>}</td>
                        <td className="px-3 py-3">
                          <Count n={s.favorite_programs} icon="libro" />
                        </td>
                        <td className="px-3 py-3">
                          <Count n={s.favorite_universities} icon="orgs" />
                        </td>
                        <td className="px-3 py-3 text-muted">{s.last_favorite_at ? fmt.format(new Date(s.last_favorite_at)) : "—"}</td>
                        <td className="px-5 py-3 text-right">
                          <Link href={file} className="whitespace-nowrap font-medium text-opulent hover:underline">
                            {c.viewFile} →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-6 text-sm text-muted">{c.noMatches}</p>
          )}
        </div>
      )}
    </CampusShell>
  );
}

function Count({ n, icon }: { n: number; icon: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${n ? "bg-[#e5487a]/10 text-[#b0285a]" : "text-muted"}`}>
      <Icon name={n ? "corazon" : icon} size={13} />
      {n}
    </span>
  );
}

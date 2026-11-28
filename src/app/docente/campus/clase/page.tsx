import Link from "next/link";
import { ChartCard } from "@/components/charts/charts";
import { CampusShell } from "@/app/m/campus/shell";
import { staffCampusClass } from "@/lib/campus";
import { getDict } from "@/lib/i18n";
import { campusText } from "@/lib/i18n-campus";
import { requireStaff } from "../../access";
import { UrlSelect } from "../../mento/picker";
import { pickClass } from "../class-picker";
import { CampusHero, Meter, RiasecMix } from "../ui";

// Lo que más le interesa a la clase: tipos RIASEC y favoritos más guardados (sin nombres)
export default async function StaffCampusClass({ searchParams }: { searchParams: Promise<{ clase?: string }> }) {
  const [{ me }, { t, lang }, sp] = await Promise.all([requireStaff("campus"), getDict(), searchParams]);
  const c = campusText(lang);
  const { classes, klass } = await pickClass(sp.clase);
  const d = klass ? await staffCampusClass(klass.class_id) : null;
  const names = new Intl.DisplayNames([lang], { type: "region" });

  return (
    <CampusShell me={me} t={t} lang={lang} section="clase">
      <CampusHero
        icon="grafico"
        eyebrow={c.staffEyebrow}
        title={c.tileClass}
        lead={klass ? `${klass.class_name} · ${klass.organization_name}` : c.tileClassBody}
        aside={
          klass ? (
            <UrlSelect name="clase" label={c.klass} value={klass.class_id} options={classes.map((k) => ({ value: k.class_id, label: `${k.class_name} · ${k.organization_name} (${k.students})` }))} />
          ) : null
        }
      >
        {d ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Meter icon="brujula" label={c.withProfileShort} n={d.with_profile} total={d.students} tone="bg-celeste" />
            <Meter icon="corazon" label={c.withFavsShort} n={d.with_favorites} total={d.students} tone="bg-[#e5487a]/80" />
          </div>
        ) : null}
      </CampusHero>

      {!d ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface p-6 text-muted">{c.noClasses}</p>
      ) : (
        <div className="mt-6 grid gap-5 xl:grid-cols-3">
          <ChartCard title={c.riasecMix} sub={`${c.classProfile} · ${c.classWithProfile(d.with_profile, d.students)}`}>
            <RiasecMix counts={d.holland} lang={lang} />
          </ChartCard>
          <ChartCard title={c.mostSavedPrograms}>
            {d.top_programs.length ? (
              <Ranked
                items={d.top_programs.map((p) => ({
                  key: p.name,
                  label: <Link href={`/m/campus/carreras?q=${encodeURIComponent(p.name)}`} className="font-medium hover:text-opulent">{p.name}</Link>,
                  sub: c.offeredBy(p.universities),
                  n: p.n,
                }))}
                total={d.students}
                count={c.studentsN}
              />
            ) : (
              <p className="text-sm text-muted">{c.nothingSaved}</p>
            )}
          </ChartCard>
          <ChartCard title={c.mostSavedUnis}>
            {d.top_universities.length ? (
              <Ranked
                items={d.top_universities.map((u) => ({
                  key: u.id,
                  label: <Link href={`/m/campus/u/${u.id}`} className="font-medium hover:text-opulent">{u.name}</Link>,
                  sub: names.of(u.country_code) ?? u.country_code,
                  n: u.n,
                }))}
                total={d.students}
                count={c.studentsN}
              />
            ) : (
              <p className="text-sm text-muted">{c.nothingSaved}</p>
            )}
          </ChartCard>
        </div>
      )}
    </CampusShell>
  );
}

// Lista numerada con barra: cuántos alumnos de la clase lo guardaron
function Ranked({ items, total, count }: { items: { key: string; label: React.ReactNode; sub: string; n: number }[]; total: number; count: (n: number) => string }) {
  return (
    <ol className="flex flex-col gap-3.5">
      {items.map((it, i) => (
        <li key={it.key} className="flex items-start gap-3 text-sm">
          <span className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${i < 3 ? "bg-opulent text-white" : "bg-oat text-muted"}`}>{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">{it.label}</span>
              <span className="shrink-0 text-xs font-semibold">{count(it.n)}</span>
            </span>
            <span className="block truncate text-xs text-muted">{it.sub}</span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full bg-[#e5487a]/70" style={{ width: `${total ? Math.min((it.n / total) * 100, 100) : 0}%` }} />
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

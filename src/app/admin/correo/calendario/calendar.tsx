"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/icon";
import { CAL_COLORS, type CalColor, type CalEvent, tzLabel } from "@/lib/calendar-format";
import { cancelEvent, saveEvent } from "./actions";

// Semana estilo agenda: 7 columnas (Dom a Sáb), filas de 30 min de 05:00 a 24:00, mes chico a la izquierda.
// Todo se dibuja en el navegador con su zona horaria (el servidor solo entrega los eventos).

const DAY_START = 5 * 60;
const DAY_END = 24 * 60;
const ROW = 26; // px por media hora
const ROWS = (DAY_END - DAY_START) / 30;
const DOW = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DOW_MINI = ["D", "L", "M", "M", "J", "V", "S"];

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfWeek = (d: Date) => addDays(d, -d.getDay());
const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es", o).format(d);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// "Hora actual" solo en el navegador (en el servidor es null y no se dibuja nada que dependa de la zona horaria)
const subscribeMinute = (cb: () => void) => {
  const id = window.setInterval(cb, 30_000);
  return () => window.clearInterval(id);
};
const minuteNow = () => Math.floor(Date.now() / 60_000);

type Seg = { ev: CalEvent; top: number; height: number; lane: number; lanes: number; startsBefore: boolean };

function daySegments(events: CalEvent[], day: Date): Seg[] {
  const d0 = day.getTime();
  const lo = d0 + DAY_START * 60_000;
  const hi = d0 + DAY_END * 60_000;
  const segs = events
    .map((ev) => {
      const s = new Date(ev.starts_at).getTime();
      const e = new Date(ev.ends_at).getTime();
      if (e <= d0 || s >= hi) return null;
      const a = Math.max(s, lo);
      const b = Math.min(e, hi);
      const top = ((Math.min(a, hi - 15 * 60_000) - lo) / 60_000 / 30) * ROW;
      const height = Math.max(((b - a) / 60_000 / 30) * ROW, ROW * 0.8);
      return { ev, top, height, lane: 0, lanes: 1, startsBefore: s < lo, s: a, e: Math.max(b, a + 15 * 60_000) };
    })
    .filter((x): x is Seg & { s: number; e: number } => !!x)
    .sort((x, y) => x.s - y.s || y.e - x.e);
  // Eventos superpuestos: se reparten en carriles dentro de cada grupo
  let group: (Seg & { s: number; e: number })[] = [];
  let groupEnd = 0;
  const flush = () => {
    const ends: number[] = [];
    for (const g of group) {
      let lane = ends.findIndex((end) => end <= g.s);
      if (lane === -1) lane = ends.push(0) - 1;
      ends[lane] = g.e;
      g.lane = lane;
    }
    for (const g of group) g.lanes = ends.length;
    group = [];
  };
  for (const sg of segs) {
    if (group.length && sg.s >= groupEnd) flush();
    group.push(sg);
    groupEnd = Math.max(groupEnd, sg.e);
  }
  flush();
  return segs;
}

type Draft = { id: string | null; title: string; date: string; start: string; end: string; color: CalColor; video: boolean; guests: string; description: string; notify: boolean };

function draftFor(day: Date, minutes: number): Draft {
  const s = Math.min(minutes, DAY_END - 30);
  const e = Math.min(s + 60, DAY_END);
  return { id: null, title: "", date: ymd(day), start: `${pad(Math.floor(s / 60))}:${pad(s % 60)}`, end: e >= DAY_END ? "00:00" : `${pad(Math.floor(e / 60))}:${pad(e % 60)}`, color: "celeste", video: true, guests: "", description: "", notify: true };
}
function draftFromEvent(ev: CalEvent): Draft {
  const s = new Date(ev.starts_at);
  const e = new Date(ev.ends_at);
  return {
    id: ev.id, title: ev.title, date: ymd(s), start: hm(s), end: hm(e), color: ev.color, video: !!ev.video_url,
    guests: ev.guests.map((g) => (g.name ? `${g.name} <${g.address}>` : g.address)).join(", "), description: ev.description, notify: true,
  };
}

export function CalendarView({ events, anchor, hasVideo }: { events: CalEvent[]; anchor: string | null; hasVideo: boolean }) {
  const nowMin = useSyncExternalStore(subscribeMinute, minuteNow, () => null);
  if (nowMin === null) return <div className="mt-6 h-[70vh] animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  return <Calendar events={events} anchor={anchor} hasVideo={hasVideo} now={new Date(nowMin * 60_000)} />;
}

function Calendar({ events, anchor, hasVideo, now }: { events: CalEvent[]; anchor: string | null; hasVideo: boolean; now: Date }) {
  const router = useRouter();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const focus = anchor ? parseYmd(anchor) : today;
  const week0 = startOfWeek(focus);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week0, i));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const opened = events.find((e) => e.id === openId) ?? null;

  // Al abrir, la grilla arranca en las 8:00 (o una hora antes de ahora si es más tarde)
  useEffect(() => {
    const h = Math.max(8 * 60, Math.min(new Date().getHours() * 60 - 60, 17 * 60));
    scroller.current?.scrollTo({ top: ((h - DAY_START) / 30) * ROW });
  }, []);

  const go = (d: Date) => router.push(`/admin/correo/calendario?d=${ymd(d)}`);
  const title = (() => {
    const a = days[0];
    const b = days[6];
    if (a.getMonth() === b.getMonth()) return cap(fmt(a, { month: "long", year: "numeric" }));
    if (a.getFullYear() === b.getFullYear()) return `${cap(fmt(a, { month: "short" }))} – ${fmt(b, { month: "short", year: "numeric" })}`;
    return `${cap(fmt(a, { month: "short", year: "numeric" }))} – ${fmt(b, { month: "short", year: "numeric" })}`;
  })();
  const upcoming = events.filter((e) => new Date(e.ends_at) > now).slice(0, 6);
  const nowTop = ((now.getHours() * 60 + now.getMinutes() - DAY_START) / 30) * ROW;

  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      {/* Columna izquierda: crear, mes completo y próximos */}
      <aside className="space-y-5">
        <button
          type="button"
          onClick={() => setDraft(draftFor(focus.getTime() === today.getTime() ? today : focus, Math.max(DAY_START, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30)))}
          className="inline-flex items-center gap-2 rounded-2xl bg-opulent px-5 py-3 font-display text-sm font-semibold text-white shadow-md hover:bg-opulent/90"
        >
          <Icon name="mas" size={18} /> Crear
        </button>
        <MiniMonth key={ymd(focus)} focus={focus} today={today} week0={week0} events={events} onPick={go} />
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="font-display text-sm font-semibold">Próximos</h2>
          {upcoming.length ? (
            <ul className="mt-3 space-y-2.5">
              {upcoming.map((e) => {
                const s = new Date(e.starts_at);
                return (
                  <li key={e.id}>
                    <button type="button" onClick={() => setOpenId(e.id)} className="flex w-full items-start gap-2.5 rounded-lg text-left hover:bg-oat/60">
                      <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: CAL_COLORS[e.color].bg }} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{e.title}</span>
                        <span className="block text-xs text-muted">
                          {cap(fmt(s, { weekday: "short", day: "numeric", month: "short" }))} · {hm(s)}
                          {e.video_url ? " · Videollamada" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No hay eventos próximos.</p>
          )}
        </section>
        {!hasVideo ? (
          <p className="rounded-2xl border border-[#c98a12]/40 bg-[#c98a12]/10 p-4 text-xs text-[#7a5310]">
            Para crear videollamadas falta cargar la clave de Daily (<code>DAILY_API_KEY</code>) en Vercel. El calendario y las invitaciones funcionan igual.
          </p>
        ) : null}
      </aside>

      {/* Semana */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <button type="button" onClick={() => go(today)} className="rounded-lg border border-line px-3.5 py-1.5 font-display text-sm hover:bg-oat">
            Hoy
          </button>
          <button type="button" onClick={() => go(addDays(focus, -7))} aria-label="Semana anterior" className="rounded-full p-1.5 hover:bg-oat">
            <Icon name="izq" size={18} />
          </button>
          <button type="button" onClick={() => go(addDays(focus, 7))} aria-label="Semana siguiente" className="rounded-full p-1.5 hover:bg-oat">
            <Icon name="der" size={18} />
          </button>
          <h2 className="ml-1 font-display text-lg font-semibold">{title}</h2>
          {toast ? (
            <p role="status" className="ml-auto rounded-lg bg-celeste/12 px-3 py-1.5 text-sm text-opulent">
              {toast}
            </p>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[760px]">
            {/* Encabezado de días */}
            <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-line">
              <div className="flex items-end justify-end px-1.5 pb-1 text-[10px] text-muted">{tzLabel(Intl.DateTimeFormat().resolvedOptions().timeZone)}</div>
              {days.map((d) => {
                const isToday = d.getTime() === today.getTime();
                return (
                  <div key={d.getTime()} className="border-l border-line px-2 py-2 text-center">
                    <p className={`font-display text-[11px] font-semibold uppercase tracking-wide ${isToday ? "text-celeste" : "text-muted"}`}>{DOW[d.getDay()]}</p>
                    <p className={`mx-auto mt-0.5 inline-flex size-10 items-center justify-center rounded-full font-display text-xl tabular-nums ${isToday ? "bg-celeste font-bold text-white" : ""}`}>
                      {d.getDate()}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Grilla de medias horas */}
            <div ref={scroller} className="max-h-[calc(100vh-18rem)] min-h-[420px] overflow-y-auto">
              <div className="relative grid grid-cols-[56px_repeat(7,minmax(0,1fr))]" style={{ height: ROWS * ROW }}>
                <div className="relative">
                  {Array.from({ length: ROWS / 2 }, (_, i) => (
                    <span key={i} className="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted" style={{ top: i * 2 * ROW }}>
                      {i === 0 ? "" : `${pad(5 + i)}:00`}
                    </span>
                  ))}
                </div>
                {days.map((d) => {
                  const segs = daySegments(events, d);
                  const isToday = d.getTime() === today.getTime();
                  return (
                    <div key={d.getTime()} className="relative border-l border-line">
                      {Array.from({ length: ROWS }, (_, r) => (
                        <button
                          key={r}
                          type="button"
                          aria-label={`Crear evento el ${fmt(d, { weekday: "long", day: "numeric" })} a las ${pad(Math.floor((DAY_START + r * 30) / 60))}:${pad((DAY_START + r * 30) % 60)}`}
                          onClick={() => setDraft(draftFor(d, DAY_START + r * 30))}
                          className={`block w-full hover:bg-celeste/8 ${r % 2 ? "border-b border-line" : "border-b border-dashed border-line/50"}`}
                          style={{ height: ROW }}
                        />
                      ))}
                      {segs.map((sg) => {
                        const c = CAL_COLORS[sg.ev.color];
                        const s = new Date(sg.ev.starts_at);
                        const e = new Date(sg.ev.ends_at);
                        const short = sg.height < ROW * 1.6;
                        return (
                          <button
                            key={sg.ev.id}
                            type="button"
                            onClick={() => setOpenId(sg.ev.id)}
                            className="absolute overflow-hidden rounded-md px-1.5 py-0.5 text-left text-white shadow-sm ring-1 ring-surface hover:brightness-110"
                            style={{ top: sg.top + 1, height: sg.height - 2, left: `calc(${(sg.lane / sg.lanes) * 100}% + 2px)`, width: `calc(${100 / sg.lanes}% - 4px)`, background: c.bg }}
                          >
                            <span className={`block truncate text-xs font-semibold ${short ? "inline" : ""}`}>
                              {sg.ev.video_url ? "🎥 " : ""}
                              {sg.ev.title}
                            </span>
                            <span className={`text-[11px] opacity-90 ${short ? "ml-1 inline" : "block"}`}>
                              {sg.startsBefore ? "…" : hm(s)} – {hm(e)}
                            </span>
                          </button>
                        );
                      })}
                      {isToday && nowTop >= 0 && nowTop <= ROWS * ROW ? (
                        <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top: nowTop }}>
                          <span className="absolute -left-1.5 -top-1.5 size-3 rounded-full bg-[#e0453a]" />
                          <span className="block h-0.5 bg-[#e0453a]" />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {opened ? (
        <EventCard
          ev={opened}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setDraft(draftFromEvent(opened));
            setOpenId(null);
          }}
          onDone={(msg) => {
            setOpenId(null);
            setToast(msg);
            router.refresh();
          }}
        />
      ) : null}
      {draft ? (
        <EventForm
          initial={draft}
          hasVideo={hasVideo}
          onClose={() => setDraft(null)}
          onSaved={(msg, date) => {
            setDraft(null);
            setToast(msg);
            if (date && startOfWeek(parseYmd(date)).getTime() !== week0.getTime()) go(parseYmd(date));
            else router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

// Mes completo, con puntos en los días que tienen eventos; la semana visible queda marcada
function MiniMonth({ focus, today, week0, events, onPick }: { focus: Date; today: Date; week0: Date; events: CalEvent[]; onPick: (d: Date) => void }) {
  const [offset, setOffset] = useState(0);
  const month = new Date(focus.getFullYear(), focus.getMonth() + offset, 1);
  const start = startOfWeek(month);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const busy = useMemo(() => {
    const set = new Set<string>();
    for (const e of events) {
      const end = new Date(e.ends_at);
      for (let d = new Date(e.starts_at); d < end; d = addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), 1)) set.add(ymd(d));
    }
    return set;
  }, [events]);
  const weekEnd = addDays(week0, 7).getTime();
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold">{cap(fmt(month, { month: "long", year: "numeric" }))}</h2>
        <span className="flex">
          <button type="button" onClick={() => setOffset(offset - 1)} aria-label="Mes anterior" className="rounded-full p-1 hover:bg-oat">
            <Icon name="izq" size={16} />
          </button>
          <button type="button" onClick={() => setOffset(offset + 1)} aria-label="Mes siguiente" className="rounded-full p-1 hover:bg-oat">
            <Icon name="der" size={16} />
          </button>
        </span>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center">
        {DOW_MINI.map((d, i) => (
          <span key={i} className="py-1 text-[11px] font-semibold text-muted">
            {d}
          </span>
        ))}
        {cells.map((d) => {
          const inMonth = d.getMonth() === month.getMonth();
          const isToday = d.getTime() === today.getTime();
          const inWeek = d.getTime() >= week0.getTime() && d.getTime() < weekEnd;
          return (
            <button
              key={d.getTime()}
              type="button"
              onClick={() => onPick(d)}
              aria-label={fmt(d, { dateStyle: "full" })}
              className={`relative mx-auto my-0.5 inline-flex size-8 items-center justify-center rounded-full text-xs tabular-nums transition-colors ${
                isToday ? "bg-celeste font-bold text-white" : inWeek ? "bg-celeste/15 font-semibold text-opulent" : inMonth ? "hover:bg-oat" : "text-muted/60 hover:bg-oat"
              }`}
            >
              {d.getDate()}
              {busy.has(ymd(d)) && !isToday ? <span className="absolute bottom-0.5 size-1 rounded-full bg-celeste" /> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-opulent/40 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`w-full ${wide ? "max-w-2xl" : "max-w-lg"} rounded-2xl border border-line bg-surface shadow-2xl`}>
        {children}
      </div>
    </div>
  );
}

function EventCard({ ev, onClose, onEdit, onDone }: { ev: CalEvent; onClose: () => void; onEdit: () => void; onDone: (msg: string) => void }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = new Date(ev.starts_at);
  const e = new Date(ev.ends_at);
  const sameDay = ymd(s) === ymd(e) || (hm(e) === "00:00" && ymd(addDays(s, 1)) === ymd(e));
  const when = sameDay
    ? `${cap(fmt(s, { weekday: "long", day: "numeric", month: "long" }))} · ${hm(s)} – ${hm(e)}`
    : `${cap(fmt(s, { weekday: "short", day: "numeric", month: "short" }))} ${hm(s)} – ${fmt(e, { weekday: "short", day: "numeric", month: "short" })} ${hm(e)}`;
  const share = ev.video_url ? `${ev.title}\n${when}\nUnite a la videollamada (solo tenés que poner tu nombre): ${ev.video_url}` : "";
  return (
    <Modal title={ev.title} onClose={onClose}>
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="mt-2 size-3.5 shrink-0 rounded" style={{ background: CAL_COLORS[ev.color].bg }} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold text-balance">{ev.title}</h2>
          <p className="mt-0.5 text-sm text-muted">{when}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-1.5 text-xl leading-none text-muted hover:bg-oat">
          ×
        </button>
      </div>
      <div className="space-y-4 px-5 py-4">
        {ev.video_url ? (
          <div className="rounded-xl border border-line bg-oat/50 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <a href={ev.video_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-opulent px-4 py-2 font-display text-sm font-semibold text-white hover:bg-opulent/90">
                <Icon name="video" size={17} /> Unirme a la videollamada
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(ev.video_url!).then(() => setCopied(true));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:bg-oat"
              >
                <Icon name="link" size={15} /> {copied ? "Copiado" : "Copiar link"}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:bg-oat">
                WhatsApp
              </a>
            </div>
            <p className="mt-2 truncate text-xs text-muted">{ev.video_url}</p>
            <p className="mt-1 text-xs text-muted">Los invitados entran desde el navegador poniendo solo su nombre. Se puede compartir pantalla.</p>
          </div>
        ) : null}
        {ev.guests.length ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Invitados · {ev.guests.length}</p>
            <ul className="mt-1.5 space-y-1 text-sm">
              {ev.guests.map((g) => (
                <li key={g.address} className="truncate">
                  {g.name ? (
                    <>
                      <span className="font-medium">{g.name}</span> <span className="text-muted">{g.address}</span>
                    </>
                  ) : (
                    g.address
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {ev.description ? <p className="whitespace-pre-wrap text-sm">{ev.description}</p> : null}
        {err ? <p className="text-sm text-[#a3204f]">{err}</p> : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const notify = ev.guests.length ? window.confirm("¿Avisar por mail a los invitados que se cancela?") : false;
            if (!ev.guests.length && !window.confirm("¿Cancelar este evento?")) return;
            start(async () => {
              const r = await cancelEvent(ev.id, notify);
              if (r.ok) onDone(r.message ?? "Evento cancelado");
              else setErr(r.error);
            });
          }}
          className="mr-auto rounded-lg px-3 py-2 text-sm text-[#a3204f] hover:bg-[#e5487a]/10 disabled:opacity-50"
        >
          Cancelar evento
        </button>
        <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 font-display text-sm hover:bg-oat">
          <Icon name="lapiz" size={15} /> Editar
        </button>
      </div>
    </Modal>
  );
}

function EventForm({ initial, hasVideo, onClose, onSaved }: { initial: Draft; hasVideo: boolean; onClose: () => void; onSaved: (msg: string, date?: string) => void }) {
  const [d, setD] = useState<Draft>({ ...initial, video: initial.video && (hasVideo || !!initial.id) });
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const crosses = d.end <= d.start;
  const hasGuests = /@/.test(d.guests);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const s = new Date(`${d.date}T${d.start}:00`);
    const base = new Date(`${d.date}T${d.end}:00`);
    const en = crosses ? new Date(base.getTime() + 86400_000) : base;
    if (Number.isNaN(s.getTime()) || Number.isNaN(en.getTime())) return setErr("Revisá la fecha y los horarios");
    setErr(null);
    start(async () => {
      const r = await saveEvent({
        id: d.id, title: d.title, description: d.description, startsAt: s.toISOString(), endsAt: en.toISOString(),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone, color: d.color, guests: d.guests, video: d.video, notify: d.notify,
      });
      if (r.ok) onSaved(r.message ?? "Guardado", d.date);
      else setErr(r.error);
    });
  };

  const field = "w-full rounded-lg border border-line bg-oat/50 px-3 py-2 text-sm outline-none focus:border-celeste focus:bg-surface";
  return (
    <Modal title={d.id ? "Editar evento" : "Nuevo evento"} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-display text-lg font-semibold">{d.id ? "Editar evento" : "Nuevo evento"}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-full p-1.5 text-xl leading-none text-muted hover:bg-oat">
            ×
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">
          <input
            autoFocus
            required
            maxLength={200}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Agregá un título"
            aria-label="Título"
            className="w-full border-b-2 border-line bg-transparent pb-1.5 font-display text-xl outline-none focus:border-celeste"
          />
          <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            <label className="text-xs font-semibold text-muted">
              Fecha
              <input type="date" required value={d.date} onChange={(e) => set("date", e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className="text-xs font-semibold text-muted">
              Empieza
              <input type="time" required step={300} value={d.start} onChange={(e) => set("start", e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className="text-xs font-semibold text-muted">
              Termina
              <input type="time" required step={300} value={d.end} onChange={(e) => set("end", e.target.value)} className={`${field} mt-1`} />
            </label>
          </div>
          {crosses ? <p className="-mt-2 text-xs text-muted">Termina al día siguiente.</p> : null}

          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Color">
            {(Object.keys(CAL_COLORS) as CalColor[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={d.color === c}
                aria-label={CAL_COLORS[c].label}
                title={CAL_COLORS[c].label}
                onClick={() => set("color", c)}
                className={`size-7 rounded-full transition-transform ${d.color === c ? "scale-110 ring-2 ring-offset-2 ring-offset-surface" : "hover:scale-105"}`}
                style={{ background: CAL_COLORS[c].bg, ["--tw-ring-color" as string]: CAL_COLORS[c].bg }}
              />
            ))}
          </div>

          <label className={`flex items-start gap-3 rounded-xl border p-3.5 ${d.video ? "border-celeste bg-celeste/8" : "border-line"} ${!hasVideo && !d.id ? "opacity-60" : ""}`}>
            <input type="checkbox" checked={d.video} disabled={!hasVideo && !d.video} onChange={(e) => set("video", e.target.checked)} className="mt-1 size-4 accent-[#133039]" />
            <span>
              <span className="flex items-center gap-2 font-display text-sm font-semibold">
                <Icon name="video" size={17} /> Videollamada
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {hasVideo
                  ? "Se crea un link propio. Los invitados entran desde el navegador (computadora o celular) poniendo solo su nombre, sin cuenta. Se puede compartir pantalla."
                  : "Falta cargar DAILY_API_KEY en Vercel para crear videollamadas."}
              </span>
            </span>
          </label>

          <label className="block text-xs font-semibold text-muted">
            Invitados
            <textarea
              rows={2}
              value={d.guests}
              onChange={(e) => set("guests", e.target.value)}
              placeholder="nombre@ejemplo.com, Ana Pérez <ana@colegio.edu>"
              className={`${field} mt-1 resize-y`}
            />
            <span className="mt-1 block font-normal">Separados por coma. También podés compartir el link de la videollamada por WhatsApp sin poner mails.</span>
          </label>

          <label className="block text-xs font-semibold text-muted">
            Descripción
            <textarea rows={3} maxLength={5000} value={d.description} onChange={(e) => set("description", e.target.value)} placeholder="Temario, notas…" className={`${field} mt-1 resize-y`} />
          </label>

          {hasGuests ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.notify} onChange={(e) => set("notify", e.target.checked)} className="size-4 accent-[#133039]" />
              {d.id ? "Avisar los cambios por mail a los invitados" : "Enviar la invitación por mail (con el evento para agregar a su calendario)"}
            </label>
          ) : null}
          {err ? (
            <p className="rounded-lg bg-[#e5487a]/10 px-3 py-2 text-sm text-[#a3204f]" role="alert">
              {err}
            </p>
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 font-display text-sm hover:bg-oat">
            Cancelar
          </button>
          <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-opulent px-5 py-2 font-display text-sm font-semibold text-white hover:bg-opulent/90 disabled:opacity-60">
            {pending ? "Guardando…" : d.id ? "Guardar cambios" : hasGuests && d.notify ? "Guardar y enviar" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

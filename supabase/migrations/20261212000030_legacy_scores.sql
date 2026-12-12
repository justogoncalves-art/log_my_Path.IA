-- Puntajes heredados de otra plataforma (alumnos que terminaron el programa antes de pasar a My Path).
-- Se cargan a mano desde el reporte final de la plataforma anterior, ya en escala T (20-80).
-- compute_scores los usa solo si la persona no tiene respuestas propias en ese programa, así el
-- reporte, la afinidad de Campus (my_riasec / person_riasec) y las estadísticas del docente
-- funcionan igual que con un alumno que respondió acá. Nadie los lee ni escribe por la API.

create table public.legacy_scores (
  person_id uuid not null references public.people (id) on delete cascade,
  program_id uuid not null references public.programs (id) on delete cascade,
  dimension_id text not null references public.dimensions (id),
  t_score numeric not null check (t_score between 20 and 80),
  source text not null,
  imported_at timestamptz not null default now(),
  primary key (person_id, program_id, dimension_id)
);
alter table public.legacy_scores enable row level security;
revoke all on public.legacy_scores from anon, authenticated;

create or replace function private.compute_scores(p_person uuid, p_program uuid)
returns table (assessment_id text, dimension_id text, dimension text, raw numeric, max_possible numeric, t_score numeric, answered int, items int)
language sql stable security definer set search_path = '' as $$
  with q as (
    select q.id from public.questions q join public.chapters c on c.id = q.chapter_id
    where c.program_id = p_program and q.kind = 'simple'
  ),
  has_own as (
    select exists (select 1 from public.responses r where r.person_id = p_person and r.question_id in (select id from q)) as yes
  ),
  per_q as (
    select o.question_id, w.dimension_id, max(w.weight) as best
    from public.question_options o join public.option_weights w on w.option_id = o.id
    where o.question_id in (select id from q)
    group by o.question_id, w.dimension_id
  ),
  got as (
    select o.question_id, w.dimension_id, w.weight
    from public.responses r
    join public.question_options o on o.id = r.option_id
    join public.option_weights w on w.option_id = o.id
    where r.person_id = p_person and r.question_id in (select id from q)
  ),
  agg as (
    select pq.dimension_id, sum(pq.best) as max_possible, coalesce(sum(g.weight), 0) as raw,
           count(distinct pq.question_id)::int as items, count(distinct r.question_id)::int as answered
    from per_q pq
    left join got g on g.question_id = pq.question_id and g.dimension_id = pq.dimension_id
    left join public.responses r on r.question_id = pq.question_id and r.person_id = p_person
    group by pq.dimension_id
  ),
  own as (
    select d.assessment_id, d.id, d.name_es, a.raw, a.max_possible,
           round(least(80, greatest(20, 50 + ((a.raw - a.max_possible / 2) / nullif(a.max_possible / 6, 0)) * 10)), 1) as t,
           a.answered, a.items, d.sort
    from agg a join public.dimensions d on d.id = a.dimension_id
  ),
  legacy as (
    select d.assessment_id, d.id, d.name_es, null::numeric as raw, null::numeric as max_possible,
           l.t_score as t, 1 as answered, 1 as items, d.sort
    from public.legacy_scores l join public.dimensions d on d.id = l.dimension_id
    where l.person_id = p_person and l.program_id = p_program
  ),
  pick as (
    select * from own
    where (select yes from has_own) or not exists (select 1 from legacy)
    union all
    select * from legacy
    where not (select yes from has_own)
  )
  select p.assessment_id, p.id, p.name_es, p.raw, p.max_possible, p.t, p.answered, p.items
  from pick p
  order by p.assessment_id, p.sort;
$$;
revoke execute on function private.compute_scores(uuid, uuid) from public, anon, authenticated;

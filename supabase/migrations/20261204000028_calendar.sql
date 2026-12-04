-- Calendario de My Path (admin → Correo → Calendario). Eventos de la casilla, con videollamada opcional (Daily)
-- e invitaciones por mail con .ics. Solo el admin de la plataforma lee y escribe (escrituras por admin_cal_*).

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references public.mailboxes (id),
  uid text not null unique,                              -- UID del .ics (se mantiene al editar o cancelar)
  title text not null check (length(title) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  tz text not null default 'UTC' check (length(tz) <= 64),
  color text not null default 'celeste' check (color in ('celeste', 'opulent', 'verde', 'coral', 'ambar', 'lila')),
  guests jsonb not null default '[]'::jsonb check (jsonb_typeof(guests) = 'array' and jsonb_array_length(guests) <= 50),
  video_provider text check (video_provider in ('daily')),
  video_room text,
  video_url text,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  sequence int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '14 days')
);
create index calendar_events_range_idx on public.calendar_events (mailbox_id, starts_at);

alter table public.calendar_events enable row level security;
create policy calendar_events_admin on public.calendar_events for select to authenticated using (private.is_platform_admin());
revoke insert, update, delete, truncate on public.calendar_events from anon, authenticated;

-- Crear o editar. p: id?, mailbox_id, title, description, starts_at, ends_at, tz, color, guests,
-- video_provider?, video_room?, video_url? (si no vienen al editar, se conservan; video_clear=true los quita)
create or replace function public.admin_cal_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.calendar_events;
begin
  perform private.assert_admin();
  if nullif(p->>'id', '') is null then
    insert into public.calendar_events (mailbox_id, uid, title, description, starts_at, ends_at, tz, color, guests, video_provider, video_room, video_url)
    values ((p->>'mailbox_id')::uuid, gen_random_uuid()::text || '@mypathia.com', trim(p->>'title'), coalesce(p->>'description', ''),
      (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz, coalesce(p->>'tz', 'UTC'), coalesce(p->>'color', 'celeste'),
      coalesce(p->'guests', '[]'::jsonb), p->>'video_provider', p->>'video_room', p->>'video_url')
    returning * into v;
  else
    update public.calendar_events e set
      title = trim(p->>'title'), description = coalesce(p->>'description', ''),
      starts_at = (p->>'starts_at')::timestamptz, ends_at = (p->>'ends_at')::timestamptz,
      tz = coalesce(p->>'tz', e.tz), color = coalesce(p->>'color', e.color), guests = coalesce(p->'guests', e.guests),
      video_provider = case when (p->>'video_clear')::boolean then null else coalesce(p->>'video_provider', e.video_provider) end,
      video_room = case when (p->>'video_clear')::boolean then null else coalesce(p->>'video_room', e.video_room) end,
      video_url = case when (p->>'video_clear')::boolean then null else coalesce(p->>'video_url', e.video_url) end,
      sequence = e.sequence + 1, updated_at = now()
    where e.id = (p->>'id')::uuid and e.status = 'confirmed'
    returning * into v;
    if v.id is null then raise exception 'evento inexistente'; end if;
  end if;
  perform private.audit('cal_save', 'calendar_event', v.id::text, jsonb_build_object('guests', jsonb_array_length(v.guests), 'video', v.video_provider is not null));
  return to_jsonb(v);
end;
$$;

-- Cancelar (queda guardado como cancelado; el servidor avisa a los invitados con el .ics de cancelación)
create or replace function public.admin_cal_cancel(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.calendar_events;
begin
  perform private.assert_admin();
  update public.calendar_events set status = 'cancelled', sequence = sequence + 1, updated_at = now()
  where id = p_id and status = 'confirmed' returning * into v;
  if v.id is null then raise exception 'evento inexistente'; end if;
  perform private.audit('cal_cancel', 'calendar_event', v.id::text, '{}'::jsonb);
  return to_jsonb(v);
end;
$$;

revoke execute on function public.admin_cal_save(jsonb) from public, anon;
revoke execute on function public.admin_cal_cancel(uuid) from public, anon;
grant execute on function public.admin_cal_save(jsonb) to authenticated;
grant execute on function public.admin_cal_cancel(uuid) to authenticated;

-- Mail de bienvenida a personas elegidas una por una (además de toda la organización o una clase).
alter table public.welcome_campaigns add column if not exists person_ids uuid[]
  check (person_ids is null or (cardinality(person_ids) between 1 and 500));

-- Misma función con p_people: si viene, el envío va solo a esas personas (tienen que ser de la organización)
create or replace function public.admin_schedule_welcome(
  p_org uuid, p_class uuid, p_send_at timestamptz, p_subject text, p_html text, p_only_new boolean, p_people uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.assert_admin();
  if p_class is not null and not exists (select 1 from public.classes where id = p_class and organization_id = p_org) then
    raise exception 'clase de otra organización';
  end if;
  if p_people is not null then
    if cardinality(p_people) = 0 or cardinality(p_people) > 500 then raise exception 'elegí entre 1 y 500 personas'; end if;
    if exists (select 1 from unnest(p_people) x(id)
               where not exists (select 1 from public.memberships m where m.person_id = x.id and m.organization_id = p_org)) then
      raise exception 'persona de otra organización';
    end if;
  end if;
  if position('{{contrasena}}' in p_html) = 0 then raise exception 'la plantilla tiene que incluir {{contrasena}}'; end if;
  insert into public.welcome_campaigns (organization_id, class_id, send_at, subject, template_html, only_new, person_ids, created_by)
  values (p_org, case when p_people is null then p_class end, p_send_at, trim(p_subject), p_html, p_only_new, p_people, (select auth.uid()))
  returning id into v_id;
  perform private.audit('schedule_welcome', 'organization', p_org::text,
    jsonb_build_object('campaign', v_id, 'people', coalesce(cardinality(p_people), 0)));
  return v_id;
end;
$$;
revoke execute on function public.admin_schedule_welcome(uuid, uuid, timestamptz, text, text, boolean, uuid[]) from public, anon;
grant execute on function public.admin_schedule_welcome(uuid, uuid, timestamptz, text, text, boolean, uuid[]) to authenticated;

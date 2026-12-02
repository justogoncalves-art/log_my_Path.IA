-- Correo de My Path (admin → Correo). Resend recibe los mails del dominio y avisa por webhook;
-- el servidor los guarda acá (Resend los borra a los 30 días). Solo el admin de la plataforma lee y escribe.
-- Las escrituras del admin pasan por funciones admin_mail_* (validan admin y dejan audit_log);
-- los mails entrantes los guarda el servidor con la clave secreta (service_role).

create table public.mailboxes (
  id uuid primary key default gen_random_uuid(),
  address text not null unique check (address = lower(address) and address ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name text not null check (length(display_name) between 1 and 120),
  signature jsonb not null default '{}'::jsonb,
  catch_all boolean not null default false,  -- recibe lo que llegue a direcciones del dominio sin casilla
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references public.mailboxes (id),
  thread_id uuid not null,
  folder text not null check (folder in ('inbox', 'sent', 'archive', 'spam', 'trash')),
  direction text not null check (direction in ('in', 'out')),
  provider_id text unique,                  -- id de Resend (evita guardar dos veces el mismo mail)
  message_id text,
  in_reply_to text,
  references_ids text,
  from_addr text not null,
  from_name text,
  to_addrs jsonb not null default '[]'::jsonb,
  cc_addrs jsonb not null default '[]'::jsonb,
  reply_to jsonb not null default '[]'::jsonb,
  subject text not null default '',
  html_body text,
  text_body text,
  snippet text not null default '',
  auth jsonb,                               -- spf / dkim / dmarc informados por Resend
  is_read boolean not null default false,
  has_attachments boolean not null default false,
  at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index mail_messages_folder_idx on public.mail_messages (mailbox_id, folder, at desc);
create index mail_messages_thread_idx on public.mail_messages (thread_id, at);
create index mail_messages_msgid_idx on public.mail_messages (mailbox_id, message_id);

create table public.mail_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.mail_messages (id),
  filename text not null,
  content_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  storage_path text not null,
  content_id text,
  inline boolean not null default false,
  created_at timestamptz not null default now()
);
create index mail_attachments_message_idx on public.mail_attachments (message_id);

create table public.mail_blocked (
  mailbox_id uuid not null references public.mailboxes (id),
  address text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (mailbox_id, address)
);

alter table public.mailboxes enable row level security;
alter table public.mail_messages enable row level security;
alter table public.mail_attachments enable row level security;
alter table public.mail_blocked enable row level security;
create policy mailboxes_admin on public.mailboxes for select to authenticated using (private.is_platform_admin());
create policy mail_messages_admin on public.mail_messages for select to authenticated using (private.is_platform_admin());
create policy mail_attachments_admin on public.mail_attachments for select to authenticated using (private.is_platform_admin());
create policy mail_blocked_admin on public.mail_blocked for select to authenticated using (private.is_platform_admin());
revoke insert, update, delete, truncate on public.mailboxes, public.mail_messages, public.mail_attachments, public.mail_blocked from anon, authenticated;

-- Archivos adjuntos (entrantes y salientes): bucket privado, se abren con link firmado del servidor
insert into storage.buckets (id, name, public, file_size_limit)
values ('mail', 'mail', false, 41943040)
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Acciones del admin
-- ─────────────────────────────────────────────────────────────
create or replace function public.admin_mail_save_mailbox(p_id uuid, p_address text, p_name text, p_signature jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform private.assert_admin();
  if p_address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(trim(coalesce(p_name, ''))) = 0 then raise exception 'datos inválidos'; end if;
  if p_signature is not null and (jsonb_typeof(p_signature) <> 'object' or length(p_signature::text) > 8000) then raise exception 'firma inválida'; end if;
  if p_id is null then
    insert into public.mailboxes (address, display_name, signature, catch_all)
    values (lower(trim(p_address)), left(trim(p_name), 120), coalesce(p_signature, '{}'::jsonb),
            not exists (select 1 from public.mailboxes))
    returning id into v_id;
  else
    update public.mailboxes set address = lower(trim(p_address)), display_name = left(trim(p_name), 120),
      signature = coalesce(p_signature, signature)
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'casilla inexistente'; end if;
  end if;
  perform private.audit('mail_save_mailbox', 'mailbox', v_id::text, '{}'::jsonb);
  return v_id;
end;
$$;

-- Mueve los mensajes de una conversación que están en una carpeta (archivar, papelera, spam, recuperar)
create or replace function public.admin_mail_move(p_thread uuid, p_from text, p_to text)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform private.assert_admin();
  if p_to not in ('inbox', 'sent', 'archive', 'spam', 'trash') then raise exception 'carpeta inválida'; end if;
  update public.mail_messages m set folder = case
      when p_to = 'inbox' and m.direction = 'out' then 'sent'
      else p_to end
  where m.thread_id = p_thread and m.folder = p_from;
  get diagnostics v_n = row_count;
  perform private.audit('mail_move', 'mail_thread', p_thread::text, jsonb_build_object('from', p_from, 'to', p_to));
  return v_n;
end;
$$;

create or replace function public.admin_mail_mark(p_thread uuid, p_read boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  update public.mail_messages set is_read = p_read where thread_id = p_thread and direction = 'in' and is_read <> p_read;
end;
$$;

-- Bloquear (o desbloquear) un remitente: lo que llegue después va a Spam
create or replace function public.admin_mail_block(p_mailbox uuid, p_address text, p_block boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  if p_address !~ '^[^@\s]+@[^@\s]+$' then raise exception 'dirección inválida'; end if;
  insert into public.mail_blocked (mailbox_id, address, active) values (p_mailbox, lower(p_address), p_block)
  on conflict (mailbox_id, address) do update set active = excluded.active;
  if p_block then
    update public.mail_messages set folder = 'spam'
    where mailbox_id = p_mailbox and direction = 'in' and lower(from_addr) = lower(p_address) and folder = 'inbox';
  end if;
  perform private.audit('mail_block', 'mailbox', p_mailbox::text, jsonb_build_object('block', p_block));
end;
$$;

-- Registra un mail enviado (después de que Resend lo aceptó) con sus adjuntos
create or replace function public.admin_mail_record_sent(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_att jsonb;
begin
  perform private.assert_admin();
  insert into public.mail_messages (mailbox_id, thread_id, folder, direction, provider_id, in_reply_to, references_ids,
    from_addr, from_name, to_addrs, cc_addrs, subject, html_body, text_body, snippet, is_read, has_attachments)
  values ((p->>'mailbox_id')::uuid, coalesce((p->>'thread_id')::uuid, gen_random_uuid()), 'sent', 'out', p->>'provider_id',
    p->>'in_reply_to', p->>'references_ids', p->>'from_addr', p->>'from_name',
    coalesce(p->'to', '[]'::jsonb), coalesce(p->'cc', '[]'::jsonb), left(coalesce(p->>'subject', ''), 500),
    p->>'html', p->>'text', left(coalesce(p->>'snippet', ''), 300), true,
    jsonb_array_length(coalesce(p->'attachments', '[]'::jsonb)) > 0)
  returning id into v_id;
  for v_att in select * from jsonb_array_elements(coalesce(p->'attachments', '[]'::jsonb)) loop
    insert into public.mail_attachments (message_id, filename, content_type, size_bytes, storage_path)
    values (v_id, left(v_att->>'filename', 250), coalesce(v_att->>'content_type', 'application/octet-stream'),
      coalesce((v_att->>'size')::bigint, 0), v_att->>'path');
  end loop;
  -- Al responder, la conversación queda leída
  update public.mail_messages set is_read = true where thread_id = (p->>'thread_id')::uuid and not is_read;
  perform private.audit('mail_send', 'mail_message', v_id::text, jsonb_build_object('to', jsonb_array_length(coalesce(p->'to', '[]'::jsonb))));
  return v_id;
end;
$$;

revoke execute on function public.admin_mail_save_mailbox(uuid, text, text, jsonb) from public, anon;
revoke execute on function public.admin_mail_move(uuid, text, text) from public, anon;
revoke execute on function public.admin_mail_mark(uuid, boolean) from public, anon;
revoke execute on function public.admin_mail_block(uuid, text, boolean) from public, anon;
revoke execute on function public.admin_mail_record_sent(jsonb) from public, anon;
grant execute on function public.admin_mail_save_mailbox(uuid, text, text, jsonb) to authenticated;
grant execute on function public.admin_mail_move(uuid, text, text) to authenticated;
grant execute on function public.admin_mail_mark(uuid, boolean) to authenticated;
grant execute on function public.admin_mail_block(uuid, text, boolean) to authenticated;
grant execute on function public.admin_mail_record_sent(jsonb) to authenticated;

-- Correo: cada mail por separado (no por conversación). Mover y marcar actúan sobre un mensaje.
-- thread_id se sigue guardando para que las respuestas lleven In-Reply-To/References.

create or replace function public.admin_mail_move_message(p_id uuid, p_to text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  if p_to not in ('inbox', 'sent', 'archive', 'spam', 'trash') then raise exception 'carpeta inválida'; end if;
  update public.mail_messages m set folder = case when p_to = 'inbox' and m.direction = 'out' then 'sent' else p_to end
  where m.id = p_id;
  if not found then raise exception 'mail inexistente'; end if;
  perform private.audit('mail_move', 'mail_message', p_id::text, jsonb_build_object('to', p_to));
end;
$$;

create or replace function public.admin_mail_mark_message(p_id uuid, p_read boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  update public.mail_messages set is_read = p_read where id = p_id and is_read <> p_read;
end;
$$;

-- Al responder, solo queda leído el mail respondido (antes: toda la conversación)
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
  if p ? 'reply_to_id' then
    update public.mail_messages set is_read = true where id = (p->>'reply_to_id')::uuid and not is_read;
  end if;
  perform private.audit('mail_send', 'mail_message', v_id::text, jsonb_build_object('to', jsonb_array_length(coalesce(p->'to', '[]'::jsonb))));
  return v_id;
end;
$$;

revoke execute on function public.admin_mail_move_message(uuid, text) from public, anon;
revoke execute on function public.admin_mail_mark_message(uuid, boolean) from public, anon;
grant execute on function public.admin_mail_move_message(uuid, text) to authenticated;
grant execute on function public.admin_mail_mark_message(uuid, boolean) to authenticated;

-- Novedades para refrescar la pantalla sola: último mail guardado y no leídos de Recibidos
create or replace function public.admin_mail_stamp()
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_admin();
  return coalesce((select max(created_at)::text from public.mail_messages), '-') || '|' ||
    (select count(*) from public.mail_messages where folder = 'inbox' and not is_read)::text;
end;
$$;
revoke execute on function public.admin_mail_stamp() from public, anon;
grant execute on function public.admin_mail_stamp() to authenticated;

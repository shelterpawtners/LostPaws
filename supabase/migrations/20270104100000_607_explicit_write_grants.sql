-- #607: each API role holds only the table privileges the application uses.
-- Row level security is unchanged. Support requests keep the same member form
-- and the same administrator screens (the platform_support_* operations).

-- 1. Signed-out visitors read; they never write a table.
do $$
declare r record;
begin
  for r in select c.oid::regclass as rel from pg_catalog.pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
  loop
    execute format('revoke insert, update, delete, truncate, references, trigger on %s from anon', r.rel);
    execute format('revoke truncate, references, trigger on %s from authenticated', r.rel);
  end loop;
end $$;
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from authenticated;

revoke execute on function public.set_directory_listing_profile(uuid, jsonb) from public, anon;
revoke execute on function public.set_partner_offer_image_path(uuid, text) from public, anon;

-- 2. Business and shelter logos are photos or flat images.
update storage.buckets set allowed_mime_types = array_remove(allowed_mime_types, 'image/svg+xml')
where id = 'organization-assets';

-- 3. Support requests. A member writes the form fields and reads the request
-- and its status. Staff fields are read and written through platform_support_*.
revoke all on public.support_tickets, public.support_ticket_messages, public.support_ticket_events from authenticated;
grant insert (reporter_id, category, subject, description, persona_code, app_route, app_release, device_class, browser_family)
  on public.support_tickets to authenticated;
grant select (id, reference_code, reporter_id, category, status, subject, description, created_at, updated_at, resolved_at, closed_at)
  on public.support_tickets to authenticated;
grant insert (ticket_id, author_id, author_kind, visibility, body) on public.support_ticket_messages to authenticated;
grant select (id, ticket_id, author_kind, visibility, body, created_at) on public.support_ticket_messages to authenticated;
grant select on public.support_ticket_events to authenticated;

-- 4. A fair-use limit on what one member sends directly. Requests opened by an
-- administrator or by another operation run as the owner and are not counted here.
create function private.support_fair_use()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_hour integer;
  v_day integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('support_fair_use:' || v_uid::text, 0));
  if tg_table_name = 'support_tickets' then
    select count(*) filter (where s.created_at > now() - interval '1 hour'), count(*) into v_hour, v_day
    from public.support_tickets s where s.reporter_id = v_uid and s.created_at > now() - interval '24 hours';
    if v_hour >= 5 or v_day >= 15 then
      raise exception 'You have sent several requests already. We will answer those first. Please try again later.'
        using errcode = '23514', hint = 'support_limit';
    end if;
  else
    select count(*) into v_hour from public.support_ticket_messages m
    where m.author_id = v_uid and m.created_at > now() - interval '1 hour';
    if v_hour >= 30 then
      raise exception 'You have sent several messages already. Please try again later.'
        using errcode = '23514', hint = 'support_limit';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.support_fair_use() from public, anon, authenticated;
create trigger support_ticket_fair_use before insert on public.support_tickets
  for each row when (current_user = 'authenticated') execute function private.support_fair_use();
create trigger support_message_fair_use before insert on public.support_ticket_messages
  for each row when (current_user = 'authenticated') execute function private.support_fair_use();

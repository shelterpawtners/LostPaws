-- #607: support cases for every member, for administrators.
--
-- Extends the support tickets that exist since Issue #56:
--   * two more types: use of a ShelterCARD, and pledges or donations;
--   * an outcome for each handled case, kept apart from the ticket because the
--     person who wrote in can read their own ticket;
--   * administrators' commands to work a case, note it, link its pet and open
--     one for a member, each with its history.
-- Sends nothing. Existing tickets keep their type, status and text.

alter table public.support_tickets drop constraint support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check check (category in (
  'bug', 'account_auth', 'suggestion', 'ui_accessibility', 'marketplace_offer', 'adoption_verification',
  'privacy_safety', 'other', 'card_use', 'pledge_donation'));

create table private.support_case_outcomes (
  ticket_id uuid primary key references public.support_tickets(id) on delete cascade,
  outcome text not null check (outcome in ('answered', 'fixed', 'record_corrected', 'use_reversed', 'referred',
                                           'duplicate', 'no_reply', 'declined', 'no_action')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz not null default clock_timestamp()
);
create index support_case_outcomes_decided_by_idx on private.support_case_outcomes(decided_by);
alter table private.support_case_outcomes enable row level security;
revoke all on private.support_case_outcomes from public, anon, authenticated;
comment on table private.support_case_outcomes is
  '#607: how a handled support case ended. Administrators only, through platform_support_cases. Removed when the case is opened again; the history stays in support_ticket_events.';

-- Everything a person is on the platform. A person can be several.
create function private.support_personas(p_member_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when exists (select 1 from public.guardianships g join public.pets t on t.id = g.pet_id
                      where g.guardian_id = p_member_id and g.status = 'active' and not t.is_demo) then 'guardian' end,
    case when exists (select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
                      where m.user_id = p_member_id and m.status = 'active' and not o.is_demo
                        and o.organization_type_code in ('shelter', 'rescue')) then 'shelter' end,
    case when exists (select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
                      where m.user_id = p_member_id and m.status = 'active' and not o.is_demo
                        and o.organization_type_code is distinct from 'shelter'
                        and o.organization_type_code is distinct from 'rescue') then 'business' end,
    case when exists (select 1 from public.user_roles r where r.user_id = p_member_id
                        and r.role_code = 'platform_admin' and r.revoked_at is null) then 'administrator' end], null)
$$;
revoke all on function private.support_personas(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- Commands
-------------------------------------------------------------------------------
-- Type, urgency and status in one step. Resolved and closed need an outcome;
-- any other status clears it.
create function public.platform_update_support_case(p_ticket_id uuid, p_category text, p_severity text, p_status text,
                                                    p_outcome text default null, p_note text default null)
returns table(ticket_id uuid, category text, severity text, status text, outcome text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_old public.support_tickets;
  v_done boolean := coalesce(p_status in ('resolved', 'closed'), false);
  v_was_done boolean;
  v_old_outcome text;
  v_note text := nullif(btrim(p_note), '');
begin
  if p_category is null or p_category not in ('bug', 'account_auth', 'suggestion', 'ui_accessibility', 'marketplace_offer',
       'adoption_verification', 'privacy_safety', 'other', 'card_use', 'pledge_donation') then
    raise exception 'Choose a type' using errcode = '22023';
  end if;
  if p_severity is null or p_severity not in ('p0', 'p1', 'p2', 'p3') then
    raise exception 'Choose how urgent it is' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('new', 'triaged', 'investigating', 'waiting_on_user', 'queued_for_fix',
       'monitoring', 'resolved', 'closed') then
    raise exception 'Choose a status' using errcode = '22023';
  end if;
  if v_done and p_outcome is null then
    raise exception 'Choose how the case ended' using errcode = '22023', hint = 'outcome_required';
  end if;
  if not v_done and p_outcome is not null then
    raise exception 'Only a resolved or closed case has an outcome' using errcode = '22023';
  end if;
  if p_outcome is not null and p_outcome not in ('answered', 'fixed', 'record_corrected', 'use_reversed', 'referred',
       'duplicate', 'no_reply', 'declined', 'no_action') then
    raise exception 'Unknown outcome' using errcode = '22023';
  end if;
  if char_length(v_note) > 2000 then
    raise exception 'Write a note of at most 2000 characters' using errcode = '22023';
  end if;
  select t.* into v_old from public.support_tickets t where t.id = p_ticket_id for update;
  if v_old.id is null then
    raise exception 'Support case not found' using errcode = 'P0002';
  end if;
  v_was_done := v_old.status in ('resolved', 'closed');
  select o.outcome into v_old_outcome from private.support_case_outcomes o where o.ticket_id = v_old.id;

  if (v_old.category, v_old.severity, v_old.status) is distinct from (p_category, p_severity, p_status)
     or v_old_outcome is distinct from p_outcome then
    update public.support_tickets t
    set category = p_category, severity = p_severity, status = p_status,
        resolved_at = case when v_done then coalesce(t.resolved_at, now()) end,
        closed_at = case when p_status = 'closed' then coalesce(t.closed_at, now()) end,
        updated_at = now()
    where t.id = v_old.id;
    if v_done then
      insert into private.support_case_outcomes(ticket_id, outcome, decided_by) values (v_old.id, p_outcome, v_uid)
      on conflict (ticket_id) do update set outcome = excluded.outcome, decided_by = excluded.decided_by, decided_at = excluded.decided_at
      where private.support_case_outcomes.outcome <> excluded.outcome;
    else
      delete from private.support_case_outcomes o where o.ticket_id = v_old.id;
    end if;
    insert into public.support_ticket_events(ticket_id, actor_id, event_type, metadata)
    select v_old.id, v_uid, e.kind, e.meta from (values
      ('triaged', v_old.category <> p_category, jsonb_build_object('field', 'category', 'from', v_old.category, 'to', p_category)),
      ('severity_changed', v_old.severity <> p_severity, jsonb_build_object('from', v_old.severity, 'to', p_severity)),
      (case when v_was_done and not v_done then 'reopened' when p_status = 'resolved' then 'resolved'
            when p_status = 'closed' then 'closed' else 'status_changed' end,
       v_old.status <> p_status or v_old_outcome is distinct from p_outcome,
       jsonb_strip_nulls(jsonb_build_object('from', v_old.status, 'to', p_status, 'outcome', p_outcome)))) e(kind, changed, meta)
    where e.changed;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'support_case.update', 'support_ticket', v_old.id, 'success',
            jsonb_strip_nulls(jsonb_build_object('from', v_old.status, 'to', p_status, 'case_outcome', p_outcome)));
  end if;
  if v_note is not null then
    insert into public.support_ticket_messages(ticket_id, author_id, author_kind, visibility, body)
    values (v_old.id, v_uid, 'support_human', 'internal', v_note);
  end if;
  return query select v_old.id, p_category, p_severity, p_status, p_outcome;
end $$;
comment on function public.platform_update_support_case(uuid, text, text, text, text, text) is
  '#607: an administrator sets a case''s type, urgency and status. Resolved and closed need an outcome. The note is internal.';

create function public.platform_link_support_pet(p_ticket_id uuid, p_pet_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_old public.support_tickets;
begin
  select t.* into v_old from public.support_tickets t where t.id = p_ticket_id for update;
  if v_old.id is null then
    raise exception 'Support case not found' using errcode = 'P0002';
  end if;
  if p_pet_id is not null and not exists (select 1 from public.pets t where t.id = p_pet_id and not t.is_demo) then
    raise exception 'Pet not found' using errcode = 'P0002';
  end if;
  if v_old.related_pet_id is not distinct from p_pet_id then
    return;
  end if;
  update public.support_tickets t set related_pet_id = p_pet_id, updated_at = now() where t.id = v_old.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'support_case.link_pet', 'support_ticket', v_old.id, 'success',
          jsonb_build_object('from', v_old.related_pet_id, 'to', p_pet_id));
end $$;
comment on function public.platform_link_support_pet(uuid, uuid) is
  '#607: an administrator says which pet a case is about, or none.';

-- The member sees the subject and status under their own requests, and can read
-- the description.
create function public.platform_open_support_case(p_member_id uuid, p_category text, p_severity text, p_subject text,
                                                  p_description text, p_pet_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_id uuid;
begin
  if p_category is null or p_category not in ('bug', 'account_auth', 'suggestion', 'ui_accessibility', 'marketplace_offer',
       'adoption_verification', 'privacy_safety', 'other', 'card_use', 'pledge_donation') then
    raise exception 'Choose a type' using errcode = '22023';
  end if;
  if p_severity is null or p_severity not in ('p0', 'p1', 'p2', 'p3') then
    raise exception 'Choose how urgent it is' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_subject, ''))) not between 3 and 180 then
    raise exception 'Write a subject of 3 to 180 characters' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 3 and 8000 then
    raise exception 'Say what happened in 3 to 8000 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                 where p.id = p_member_id and u.deleted_at is null) then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if p_pet_id is not null and not exists (select 1 from public.pets t where t.id = p_pet_id and not t.is_demo) then
    raise exception 'Pet not found' using errcode = 'P0002';
  end if;
  insert into public.support_tickets(reporter_id, category, severity, subject, description, related_pet_id)
  values (p_member_id, p_category, p_severity, btrim(p_subject), btrim(p_description), p_pet_id) returning id into v_id;
  insert into public.support_ticket_events(ticket_id, actor_id, event_type, metadata)
  values (v_id, v_uid, 'created', jsonb_build_object('opened_by', 'administrator'));
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'support_case.open', 'support_ticket', v_id, 'success', jsonb_build_object('member_id', p_member_id, 'pet_id', p_pet_id));
  return v_id;
end $$;
comment on function public.platform_open_support_case(uuid, text, text, text, text, uuid) is
  '#607: an administrator opens a case for a member, for example after a phone call. Sends nothing.';

-------------------------------------------------------------------------------
-- Reads
-------------------------------------------------------------------------------
create function public.platform_support_cases(p_query text default null, p_ticket_id uuid default null, p_member_id uuid default null,
                                              p_limit integer default 50, p_offset integer default 0)
returns table(ticket_id uuid, reference_code text, subject text, description text, category text, severity text, status text,
              is_open boolean, outcome text, member_id uuid, member_name text, member_email text, personas text[],
              organization_names text[], pet_id uuid, pet_name text, offer_title text, business_name text,
              opened_by_admin boolean, created_at timestamptz, updated_at timestamptz, handled_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with page as (
    select t.*, nullif(btrim(p.full_name), '') as reporter_name, u.email::text as reporter_email, count(*) over () as total
    from public.support_tickets t
    left join public.profiles p on p.id = t.reporter_id
    left join auth.users u on u.id = t.reporter_id
    where (p_ticket_id is null or t.id = p_ticket_id)
      and (p_member_id is null or t.reporter_id = p_member_id)
      and (nullif(btrim(p_query), '') is null
           or strpos(lower(concat_ws(' ', t.reference_code, t.subject, p.full_name, u.email)), lower(btrim(p_query))) > 0)
    order by t.created_at desc, t.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.reference_code, l.subject, l.description, l.category, l.severity, l.status,
         l.status not in ('resolved', 'closed'), o.outcome, l.reporter_id, l.reporter_name, l.reporter_email,
         private.support_personas(l.reporter_id),
         array(select g.public_name from public.organization_memberships m join public.organizations g on g.id = m.organization_id
               where m.user_id = l.reporter_id and m.status = 'active' and not g.is_demo order by g.public_name, g.id),
         k.id, k.name, f.title, b.public_name,
         exists (select 1 from public.support_ticket_events e where e.ticket_id = l.id and e.event_type = 'created'
                   and e.metadata ->> 'opened_by' = 'administrator'),
         l.created_at, l.updated_at, coalesce(l.resolved_at, l.closed_at), l.total
  from page l
  left join private.support_case_outcomes o on o.ticket_id = l.id
  left join public.offer_claims c on c.id = l.related_claim_id
  left join public.pets k on k.id = coalesce(l.related_pet_id, c.pet_id)
  left join public.offers f on f.id = coalesce(l.related_offer_id, c.offer_id)
  left join public.organizations b on b.id = coalesce(l.related_organization_id, f.organization_id)
  order by l.created_at desc, l.id;
end $$;
comment on function public.platform_support_cases(text, uuid, uuid, integer, integer) is
  '#607: every support case for an administrator, newest first, at most 100 a page, with who wrote in and how it ended.';

-- Messages and changes together, oldest first.
create function public.platform_support_case_history(p_ticket_id uuid)
returns table(entry_id uuid, kind text, author_name text, from_member boolean, is_internal boolean, body text, details jsonb,
              created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if not exists (select 1 from public.support_tickets t where t.id = p_ticket_id) then
    raise exception 'Support case not found' using errcode = 'P0002';
  end if;
  return query
  select x.* from (
    select m.id, 'message'::text, nullif(btrim(p.full_name), ''), m.author_kind = 'reporter', m.visibility = 'internal',
           m.body, null::jsonb, m.created_at as at
    from public.support_ticket_messages m left join public.profiles p on p.id = m.author_id where m.ticket_id = p_ticket_id
    union all
    select e.id, e.event_type, nullif(btrim(p.full_name), ''), false, true, null, e.metadata, e.created_at
    from public.support_ticket_events e left join public.profiles p on p.id = e.actor_id where e.ticket_id = p_ticket_id) x
  order by x.at, x.id
  limit 500;
end $$;
comment on function public.platform_support_case_history(uuid) is
  '#607: a case''s messages, internal notes and changes for an administrator, oldest first.';

revoke all on function public.platform_update_support_case(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.platform_update_support_case(uuid, text, text, text, text, text) to authenticated;
revoke all on function public.platform_link_support_pet(uuid, uuid) from public, anon, authenticated;
grant execute on function public.platform_link_support_pet(uuid, uuid) to authenticated;
revoke all on function public.platform_open_support_case(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.platform_open_support_case(uuid, text, text, text, text, uuid) to authenticated;
revoke all on function public.platform_support_cases(text, uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.platform_support_cases(text, uuid, uuid, integer, integer) to authenticated;
revoke all on function public.platform_support_case_history(uuid) from public, anon, authenticated;
grant execute on function public.platform_support_case_history(uuid) to authenticated;

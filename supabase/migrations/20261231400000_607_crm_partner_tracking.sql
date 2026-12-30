-- #607 packet A1, slice 1: founder-only partner tracking for the admin CRM.
--
--   1. One stage and next follow-up date per organization.
--   2. Append-only dated notes: call, email, visit or note.
--   3. Platform-administrator reads and commands; every change is audited.
--   4. An organization's history, read from the existing audit store.
--
-- Additive. The stage is a private sales label: nothing here reads or changes
-- an organization's approval status, verification or public visibility.

create table private.partner_tracking (
  organization_id uuid primary key references public.organizations(id) on delete restrict,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'onboarding', 'active', 'at_risk')),
  next_follow_up_on date,
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default now()
);
create index partner_tracking_updated_by_idx on private.partner_tracking(updated_by);
alter table private.partner_tracking enable row level security;
revoke all on private.partner_tracking from public, anon, authenticated;

create table private.partner_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  kind text not null check (kind in ('call', 'email', 'visit', 'note')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  occurred_on date not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index partner_notes_organization_idx on private.partner_notes(organization_id, occurred_on desc, created_at desc, id desc);
create index partner_notes_created_by_idx on private.partner_notes(created_by);
alter table private.partner_notes enable row level security;
revoke all on private.partner_notes from public, anon, authenticated;
create trigger partner_notes_append_only before update or delete on private.partner_notes
  for each row execute function private.block_all_mutation();

-- The same organizations that platform_organizations() lists.
create function private.crm_is_partner(p_org public.organizations) returns boolean
language sql immutable set search_path = '' as $$
  select not p_org.is_demo and p_org.organization_type_code is distinct from 'community_program';
$$;
revoke all on function private.crm_is_partner(public.organizations) from public, anon, authenticated;

create function private.crm_require_partner(p_organization_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.organizations o where o.id = p_organization_id and private.crm_is_partner(o)) then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
end $$;
revoke all on function private.crm_require_partner(uuid) from public, anon, authenticated;

create function private.crm_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Detroit')::date;
$$;
revoke all on function private.crm_today() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- Commands
-------------------------------------------------------------------------------
create function public.platform_set_partner_tracking(p_organization_id uuid, p_stage text, p_next_follow_up_on date default null)
returns table(organization_id uuid, stage text, next_follow_up_on date, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_old private.partner_tracking;
  v_new private.partner_tracking;
begin
  if p_stage is null or p_stage not in ('new', 'contacted', 'onboarding', 'active', 'at_risk') then
    raise exception 'Choose new, contacted, onboarding, active or at risk' using errcode = '22023';
  end if;
  perform private.crm_require_partner(p_organization_id);
  insert into private.partner_tracking(organization_id, updated_by) values (p_organization_id, v_uid)
  on conflict (organization_id) do nothing;
  select t.* into v_old from private.partner_tracking t where t.organization_id = p_organization_id for update;
  -- An overdue date may stay while the stage changes; a new date may not be past.
  if p_next_follow_up_on is distinct from v_old.next_follow_up_on and p_next_follow_up_on < private.crm_today() then
    raise exception 'Choose today or a later follow-up date' using errcode = '22023';
  end if;
  if (p_stage, p_next_follow_up_on) is not distinct from (v_old.stage, v_old.next_follow_up_on) then
    return query select v_old.organization_id, v_old.stage, v_old.next_follow_up_on, v_old.updated_at;
    return;
  end if;
  update private.partner_tracking t
  set stage = p_stage, next_follow_up_on = p_next_follow_up_on, updated_by = v_uid, updated_at = now()
  where t.organization_id = p_organization_id returning t.* into v_new;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'partner_tracking.update', 'organization', p_organization_id, 'success',
          jsonb_build_object('from', v_old.stage, 'to', v_new.stage,
                             'follow_up_from', v_old.next_follow_up_on, 'follow_up_to', v_new.next_follow_up_on));
  return query select v_new.organization_id, v_new.stage, v_new.next_follow_up_on, v_new.updated_at;
end $$;
comment on function public.platform_set_partner_tracking(uuid, text, date) is
  '#607: an administrator sets the private stage and next follow-up date together; a null date clears it. Never changes approval or visibility.';

create function public.platform_add_partner_note(p_organization_id uuid, p_kind text, p_body text, p_occurred_on date default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_on date := coalesce(p_occurred_on, private.crm_today());
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('call', 'email', 'visit', 'note') then
    raise exception 'Choose call, email, visit or note' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'Write a note of 1 to 2000 characters' using errcode = '22023';
  end if;
  if v_on > private.crm_today() then
    raise exception 'Enter the day it happened, not a future date' using errcode = '22023';
  end if;
  perform private.crm_require_partner(p_organization_id);
  insert into private.partner_notes(organization_id, kind, body, occurred_on, created_by)
  values (p_organization_id, p_kind, btrim(p_body), v_on, v_uid) returning id into v_id;
  -- The text stays in the note; the audit event only points to it.
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'partner_note.add', 'organization', p_organization_id, 'success',
          jsonb_build_object('note_id', v_id, 'kind', p_kind, 'occurred_on', v_on));
  return v_id;
end $$;
comment on function public.platform_add_partner_note(uuid, text, text, date) is
  '#607: an administrator adds a private, append-only note. A correction is a new note.';

-------------------------------------------------------------------------------
-- Reads
-------------------------------------------------------------------------------
create function public.platform_partner_notes(p_organization_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table(note_id uuid, kind text, body text, occurred_on date, author_name text, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  perform private.crm_require_partner(p_organization_id);
  return query
  select n.id, n.kind, n.body, n.occurred_on, nullif(btrim(p.full_name), ''), n.created_at, count(*) over ()
  from private.partner_notes n
  left join public.profiles p on p.id = n.created_by
  where n.organization_id = p_organization_id
  order by n.occurred_on desc, n.created_at desc, n.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;

create function public.platform_partner_tracking(p_organization_ids uuid[] default null, p_limit integer default 100, p_offset integer default 0)
returns table(organization_id uuid, stage text, next_follow_up_on date, last_contact_on date, last_contact_kind text, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select o.id, coalesce(t.stage, 'new'), t.next_follow_up_on, c.occurred_on, c.kind, count(*) over ()
  from public.organizations o
  left join private.partner_tracking t on t.organization_id = o.id
  left join lateral (
    select n.occurred_on, n.kind from private.partner_notes n
    where n.organization_id = o.id and n.kind <> 'note'
    order by n.occurred_on desc, n.created_at desc, n.id desc limit 1) c on true
  where private.crm_is_partner(o)
    and (p_organization_ids is null or o.id = any (p_organization_ids))
  order by t.next_follow_up_on nulls last, o.created_at desc, o.id
  limit greatest(1, least(coalesce(p_limit, 100), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;
comment on function public.platform_partner_tracking(uuid[], integer, integer) is
  '#607: stage, follow-up and last contact to join to platform_organizations(). No saved stage reads as new; a plain note is not a contact.';

create function public.platform_partner_history(p_organization_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table(event_id bigint, action text, outcome text, actor_name text, details jsonb, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  perform private.crm_require_partner(p_organization_id);
  return query
  select a.id, a.action, a.outcome, nullif(btrim(p.full_name), ''),
         -- Named keys only: a new audit key stays hidden until it is added here.
         coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(a.context) e
                   where e.key in ('from', 'to', 'reason', 'role', 'market_side', 'terms_version', 'publication_status',
                                   'follow_up_from', 'follow_up_to', 'kind', 'occurred_on')
                     and jsonb_typeof(e.value) in ('string', 'number', 'boolean')), '{}'::jsonb),
         a.created_at, count(*) over ()
  from private.audit_events a
  left join public.profiles p on p.id = a.actor_id
  where a.target_type = 'organization' and a.target_id = p_organization_id
  order by a.created_at desc, a.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;
comment on function public.platform_partner_history(uuid, integer, integer) is
  '#607: audit events recorded on the organization, newest first. Returns no user ids, emails or note text.';

revoke all on function public.platform_set_partner_tracking(uuid, text, date) from public, anon;
grant execute on function public.platform_set_partner_tracking(uuid, text, date) to authenticated;
revoke all on function public.platform_add_partner_note(uuid, text, text, date) from public, anon;
grant execute on function public.platform_add_partner_note(uuid, text, text, date) to authenticated;
revoke all on function public.platform_partner_notes(uuid, integer, integer) from public, anon;
grant execute on function public.platform_partner_notes(uuid, integer, integer) to authenticated;
revoke all on function public.platform_partner_tracking(uuid[], integer, integer) from public, anon;
grant execute on function public.platform_partner_tracking(uuid[], integer, integer) to authenticated;
revoke all on function public.platform_partner_history(uuid, integer, integer) from public, anon;
grant execute on function public.platform_partner_history(uuid, integer, integer) to authenticated;

-- #607: Guardian-from-Shelter leads for the admin CRM.
--
--   1. One lead per adopter a shelter names (one per adoption activation).
--      The lead keeps stage, shelter and dates. Name and email are never copied:
--      they are read from the activation, so the 90-day removal covers them.
--   2. Append-only notes, deleted when the contact details are removed.
--   3. Reminder timing as settings, switched off. Nothing here sends anything.
--
-- Additive: no existing function is redefined; triggers keep the stage current.

create table private.guardian_leads (
  activation_id uuid primary key references private.adoption_activations(id) on delete cascade,
  shelter_organization_id uuid not null references public.organizations(id) on delete restrict,
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'joined', 'declined', 'opted_out', 'expired')),
  next_follow_up_on date,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index guardian_leads_shelter_idx on private.guardian_leads(shelter_organization_id);
create index guardian_leads_updated_by_idx on private.guardian_leads(updated_by);
alter table private.guardian_leads enable row level security;
revoke all on private.guardian_leads from public, anon, authenticated;

create table private.guardian_lead_notes (
  id uuid primary key default gen_random_uuid(),
  activation_id uuid not null references private.guardian_leads(activation_id) on delete cascade,
  kind text not null check (kind in ('call', 'email', 'visit', 'note')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  occurred_on date not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index guardian_lead_notes_lead_idx on private.guardian_lead_notes(activation_id, occurred_on desc, created_at desc, id desc);
create index guardian_lead_notes_created_by_idx on private.guardian_lead_notes(created_by);
alter table private.guardian_lead_notes enable row level security;
revoke all on private.guardian_lead_notes from public, anon, authenticated;
-- No edits. Removal happens only with the contact details (below).
create trigger guardian_lead_notes_no_update before update on private.guardian_lead_notes
  for each row execute function private.block_all_mutation();

create table private.guardian_lead_reminder_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  reminder_days integer[] not null default '{3,10,30,60}',
  shelter_alert_day integer not null default 75 check (shelter_alert_day between 1 and 89),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index guardian_lead_reminder_settings_updated_by_idx on private.guardian_lead_reminder_settings(updated_by);
alter table private.guardian_lead_reminder_settings enable row level security;
revoke all on private.guardian_lead_reminder_settings from public, anon, authenticated;
insert into private.guardian_lead_reminder_settings default values;

-------------------------------------------------------------------------------
-- Stage follows the invitation
-------------------------------------------------------------------------------
create function private.guardian_lead_initial_stage(p_status text, p_email text) returns text
language sql stable set search_path = '' as $$
  select case
    when p_status = 'accepted' then 'joined'
    when p_email is not null and private.adoption_email_opted_out(p_email) then 'opted_out'
    when p_status = 'declined' then 'declined'
    when p_status in ('expired', 'withdrawn', 'purged') then 'expired'
    else 'new' end;
$$;
revoke all on function private.guardian_lead_initial_stage(text, text) from public, anon, authenticated;

create function private.guardian_lead_follow_activation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_stage text;
  v_next date;
  v_other_person boolean;
begin
  if tg_op = 'INSERT' then
    insert into private.guardian_leads(activation_id, shelter_organization_id, stage, created_at)
    values (new.id, new.shelter_organization_id,
            private.guardian_lead_initial_stage(new.status, new.adopter_email), new.created_at)
    on conflict (activation_id) do nothing;
    return null;
  end if;

  select l.stage, l.next_follow_up_on into v_stage, v_next
  from private.guardian_leads l where l.activation_id = new.id for update;
  if not found then
    return null;
  end if;

  -- A corrected address is a different person: nothing carries over.
  v_other_person := old.adopter_email is not null and new.adopter_email is not null
    and private.adoption_email_digest(old.adopter_email) is distinct from private.adoption_email_digest(new.adopter_email);
  if v_other_person then
    v_stage := 'new';
    v_next := null;
    delete from private.guardian_lead_notes n where n.activation_id = new.id;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'accepted' then
      v_stage := 'joined';
    elsif new.status = 'declined' and v_stage <> 'opted_out' then
      v_stage := 'declined';
    elsif new.status in ('expired', 'withdrawn', 'purged') and v_stage not in ('joined', 'declined', 'opted_out') then
      v_stage := 'expired';
    elsif new.status in ('staged', 'invited') and old.status in ('declined', 'expired', 'withdrawn')
          and v_stage <> 'opted_out' then
      v_stage := 'new';
    end if;
  end if;

  if v_stage <> 'joined' and new.adopter_email is not null and private.adoption_email_opted_out(new.adopter_email) then
    v_stage := 'opted_out';
  end if;

  -- The 90-day removal: free text can hold contact details, so it goes too.
  if new.contact_cleared_at is not null and old.contact_cleared_at is null then
    delete from private.guardian_lead_notes n where n.activation_id = new.id;
    v_next := null;
  end if;

  -- An expired link is still followed up until the contact details are removed.
  if v_stage not in ('new', 'contacted')
     and not (v_stage = 'expired' and new.status = 'expired' and new.contact_cleared_at is null) then
    v_next := null;
  end if;

  update private.guardian_leads l
  set stage = v_stage, next_follow_up_on = v_next,
      updated_at = case when (v_stage, v_next) is distinct from (l.stage, l.next_follow_up_on) then now() else l.updated_at end
  where l.activation_id = new.id;
  return null;
end $$;
revoke all on function private.guardian_lead_follow_activation() from public, anon, authenticated;

create trigger adoption_activations_guardian_lead_new after insert on private.adoption_activations
  for each row execute function private.guardian_lead_follow_activation();
create trigger adoption_activations_guardian_lead_change after update on private.adoption_activations
  for each row when (old.status is distinct from new.status
    or old.adopter_email is distinct from new.adopter_email
    or old.contact_cleared_at is distinct from new.contact_cleared_at)
  execute function private.guardian_lead_follow_activation();

create function private.guardian_lead_follow_optout() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.guardian_leads l
  set stage = 'opted_out', next_follow_up_on = null, updated_at = now()
  from private.adoption_activations a
  where a.id = l.activation_id and l.stage not in ('joined', 'opted_out')
    and a.adopter_email is not null
    and private.adoption_email_digest(a.adopter_email) = new.email_digest;
  return null;
end $$;
revoke all on function private.guardian_lead_follow_optout() from public, anon, authenticated;
create trigger adoption_email_optouts_guardian_lead after insert on private.adoption_email_optouts
  for each row execute function private.guardian_lead_follow_optout();

insert into private.guardian_leads(activation_id, shelter_organization_id, stage, created_at)
select a.id, a.shelter_organization_id, private.guardian_lead_initial_stage(a.status, a.adopter_email), a.created_at
from private.adoption_activations a
on conflict (activation_id) do nothing;

-------------------------------------------------------------------------------
-- Commands
-------------------------------------------------------------------------------
create function public.platform_set_guardian_lead(p_activation_id uuid, p_stage text, p_next_follow_up_on date default null)
returns table(activation_id uuid, stage text, next_follow_up_on date, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_status text;
  v_cleared timestamptz;
  v_old private.guardian_leads;
  v_new private.guardian_leads;
begin
  if p_stage is null or p_stage not in ('new', 'contacted', 'declined', 'expired') then
    raise exception 'Choose new, contacted or declined' using errcode = '22023';
  end if;
  if p_stage = 'declined' and p_next_follow_up_on is not null then
    raise exception 'A declined lead has no follow-up' using errcode = '22023';
  end if;
  -- Activation first, then lead: the same order as the triggers.
  select a.status, a.contact_cleared_at into v_status, v_cleared
  from private.adoption_activations a where a.id = p_activation_id for update;
  select l.* into v_old from private.guardian_leads l where l.activation_id = p_activation_id for update;
  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  if v_old.stage in ('joined', 'opted_out') or v_status in ('declined', 'withdrawn', 'purged') or v_cleared is not null then
    raise exception 'This lead is closed' using errcode = '55000';
  end if;
  -- Expired comes from the invitation: it is never chosen, and only Declined replaces it.
  if (v_old.stage = 'expired') is distinct from (p_stage = 'expired')
     and not (v_old.stage = 'expired' and p_stage = 'declined') then
    raise exception 'An expired lead stays Expired or becomes Declined' using errcode = '22023';
  end if;
  if p_next_follow_up_on is distinct from v_old.next_follow_up_on and p_next_follow_up_on < private.crm_today() then
    raise exception 'Choose today or a later follow-up date' using errcode = '22023';
  end if;
  if (p_stage, p_next_follow_up_on) is not distinct from (v_old.stage, v_old.next_follow_up_on) then
    return query select v_old.activation_id, v_old.stage, v_old.next_follow_up_on, v_old.updated_at;
    return;
  end if;
  update private.guardian_leads l
  set stage = p_stage, next_follow_up_on = p_next_follow_up_on, updated_by = v_uid, updated_at = now()
  where l.activation_id = p_activation_id returning l.* into v_new;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'guardian_lead.update', 'adoption_activation', p_activation_id, 'success',
          jsonb_build_object('from', v_old.stage, 'to', v_new.stage,
                             'follow_up_from', v_old.next_follow_up_on, 'follow_up_to', v_new.next_follow_up_on));
  return query select v_new.activation_id, v_new.stage, v_new.next_follow_up_on, v_new.updated_at;
end $$;

create function public.platform_add_guardian_lead_note(p_activation_id uuid, p_kind text, p_body text, p_occurred_on date default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_on date := coalesce(p_occurred_on, private.crm_today());
  v_cleared timestamptz;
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
  -- The lock keeps a note from landing after the 90-day removal.
  select a.contact_cleared_at into v_cleared
  from private.adoption_activations a where a.id = p_activation_id for update;
  if not exists (select 1 from private.guardian_leads l where l.activation_id = p_activation_id) then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  if v_cleared is not null then
    raise exception 'Contact details were removed, so no new notes' using errcode = '55000';
  end if;
  insert into private.guardian_lead_notes(activation_id, kind, body, occurred_on, created_by)
  values (p_activation_id, p_kind, btrim(p_body), v_on, v_uid) returning id into v_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'guardian_lead_note.add', 'adoption_activation', p_activation_id, 'success',
          jsonb_build_object('note_id', v_id, 'kind', p_kind, 'occurred_on', v_on));
  return v_id;
end $$;

create function public.platform_set_guardian_lead_settings(p_reminder_days integer[], p_shelter_alert_day integer, p_enabled boolean default false)
returns table(enabled boolean, reminder_days integer[], shelter_alert_day integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_days integer[];
begin
  select array_agg(distinct d order by d) into v_days from unnest(p_reminder_days) d;
  if coalesce(cardinality(v_days), 0) not between 1 and 6
     or cardinality(v_days) <> cardinality(p_reminder_days)
     or exists (select 1 from unnest(p_reminder_days) d where d is null or d not between 1 and 89) then
    raise exception 'Enter 1 to 6 different days, each from 1 to 89' using errcode = '22023';
  end if;
  if p_shelter_alert_day is null or p_shelter_alert_day not between 1 and 89 then
    raise exception 'Enter a shelter alert day from 1 to 89' using errcode = '22023';
  end if;
  update private.guardian_lead_reminder_settings s
  set enabled = coalesce(p_enabled, false), reminder_days = v_days, shelter_alert_day = p_shelter_alert_day,
      updated_by = v_uid, updated_at = now()
  where s.singleton;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'guardian_lead_settings.update', 'guardian_lead_settings', null, 'success',
          jsonb_build_object('enabled', coalesce(p_enabled, false), 'reminder_days', v_days, 'shelter_alert_day', p_shelter_alert_day));
  return query select s.enabled, s.reminder_days, s.shelter_alert_day, s.updated_at
  from private.guardian_lead_reminder_settings s;
end $$;

-------------------------------------------------------------------------------
-- Reads
-------------------------------------------------------------------------------
create function public.platform_guardian_leads(
  p_stage text default null, p_shelter_organization_id uuid default null, p_due_only boolean default false,
  p_activation_id uuid default null, p_limit integer default 50, p_offset integer default 0)
returns table(activation_id uuid, shelter_organization_id uuid, shelter_name text, pet_name text, species text,
              adopter_name text, adopter_email text, stage text, named_at timestamptz, invited_at timestamptz,
              next_follow_up_on date, contact_removed boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select l.activation_id, l.shelter_organization_id, o.public_name, a.pet_name, a.species,
         a.adopter_name, a.adopter_email, l.stage, l.created_at, a.invited_at,
         l.next_follow_up_on, a.contact_cleared_at is not null, count(*) over ()
  from private.guardian_leads l
  join private.adoption_activations a on a.id = l.activation_id
  join public.organizations o on o.id = l.shelter_organization_id
  where not a.is_demo
    and (p_stage is null or l.stage = p_stage)
    and (p_shelter_organization_id is null or l.shelter_organization_id = p_shelter_organization_id)
    and (p_activation_id is null or l.activation_id = p_activation_id)
    and (not coalesce(p_due_only, false)
         or (l.stage in ('new', 'contacted', 'expired') and l.next_follow_up_on <= private.crm_today()))
  order by l.next_follow_up_on nulls last, l.created_at desc, l.activation_id
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;

create function public.shelter_guardian_leads(p_organization_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table(activation_id uuid, pet_name text, species text, adopter_name text, adopter_email text,
              stage text, named_at timestamptz, invited_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null
     or not (coalesce(private.cl07_is_shelter_member(p_organization_id, (select auth.uid())), false)
             or coalesce(private.is_platform_admin(), false)) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  return query
  select l.activation_id, a.pet_name, a.species, a.adopter_name, a.adopter_email,
         l.stage, l.created_at, a.invited_at, count(*) over ()
  from private.guardian_leads l
  join private.adoption_activations a on a.id = l.activation_id
  where l.shelter_organization_id = p_organization_id
  order by l.created_at desc, l.activation_id
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;

create function public.platform_guardian_lead_notes(p_activation_id uuid, p_limit integer default 50, p_offset integer default 0)
returns table(note_id uuid, kind text, body text, occurred_on date, author_name text, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if not exists (select 1 from private.guardian_leads l where l.activation_id = p_activation_id) then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  return query
  select n.id, n.kind, n.body, n.occurred_on, nullif(btrim(p.full_name), ''), n.created_at, count(*) over ()
  from private.guardian_lead_notes n
  left join public.profiles p on p.id = n.created_by
  where n.activation_id = p_activation_id
  order by n.occurred_on desc, n.created_at desc, n.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;

create function public.platform_guardian_lead_settings()
returns table(enabled boolean, reminder_days integer[], shelter_alert_day integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query select s.enabled, s.reminder_days, s.shelter_alert_day, s.updated_at
  from private.guardian_lead_reminder_settings s;
end $$;

-- Who would be due today. A read only: nothing sends. The opt-out list is
-- checked again here, whatever the stored stage says.
create function public.platform_guardian_lead_reminder_queue()
returns table(activation_id uuid, shelter_organization_id uuid, days_since_invited integer, reminder_day integer, shelter_alert boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select q.activation_id, q.shelter_organization_id, q.days, q.reminder_day, q.shelter_alert
  from (
    select l.activation_id, l.shelter_organization_id, d.days,
           -- Links last 30 days, so a later reminder needs a fresh link from whoever sends it.
           (select max(r) from unnest(s.reminder_days) r where r <= d.days) as reminder_day,
           d.days >= s.shelter_alert_day as shelter_alert
    from private.guardian_lead_reminder_settings s
    join private.guardian_leads l on l.stage in ('new', 'contacted', 'expired')
    join private.adoption_activations a on a.id = l.activation_id
    cross join lateral (select private.crm_today() - (a.invited_at at time zone 'America/Detroit')::date as days) d
    where s.enabled and not a.is_demo and a.invited_at is not null
      and a.status in ('invited', 'expired')
      and a.adopter_email is not null and not private.adoption_email_opted_out(a.adopter_email)
  ) q
  where q.reminder_day is not null or q.shelter_alert
  order by q.days desc, q.activation_id;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.platform_set_guardian_lead(uuid, text, date)',
    'public.platform_add_guardian_lead_note(uuid, text, text, date)',
    'public.platform_set_guardian_lead_settings(integer[], integer, boolean)',
    'public.platform_guardian_leads(text, uuid, boolean, uuid, integer, integer)',
    'public.shelter_guardian_leads(uuid, integer, integer)',
    'public.platform_guardian_lead_notes(uuid, integer, integer)',
    'public.platform_guardian_lead_settings()',
    'public.platform_guardian_lead_reminder_queue()']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

comment on table private.guardian_leads is
  '#607: one lead per adopter a shelter named. Stage, shelter and dates only; contact details stay on the activation and leave with its 90-day removal. RPCs only.';

-- K2 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation. E2 (explicit Data API
-- grants) and the scoped LC-0 integrity prerequisites remain unresolved.
--
-- B08 / LC-1: market-side reference data and organization side participation.
--
-- Additive only:
--   * no existing table, column, function, policy, grant or row is changed;
--   * existing organizations are NOT converted or backfilled;
--   * public Marketplace, offer and claim behavior is unchanged (offers are not
--     bound to sides in this packet; see LC-2, deferred).
--
-- Grants are explicit so the result is identical whether or not the project
-- auto-exposes new tables (#345 sets auto_expose_new_tables = false).

-------------------------------------------------------------------------------
-- 1. Market-side reference data
-------------------------------------------------------------------------------
create table public.market_sides (
  code text primary key check (code in ('pets','people')),
  label text not null check (char_length(btrim(label)) between 1 and 40),
  legacy_channel public.market_channel not null unique check (legacy_channel in ('pet','rave')),
  sort_order smallint not null unique,
  created_at timestamptz not null default now()
);

insert into public.market_sides(code, label, legacy_channel, sort_order) values
  ('pets', 'For Pets', 'pet', 10),
  ('people', 'For People', 'rave', 20);

-- Reference codes and their legacy channel mapping are stable identifiers.
create function private.k2_guard_market_side_reference() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.code is distinct from old.code or new.legacy_channel is distinct from old.legacy_channel then
    raise exception 'Market side codes and legacy channel mappings are immutable' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.k2_guard_market_side_reference() from public, anon, authenticated;

create trigger market_sides_reference_guard before update on public.market_sides
  for each row execute function private.k2_guard_market_side_reference();
create trigger market_sides_no_delete before delete on public.market_sides
  for each row execute function private.block_all_mutation();
create trigger market_sides_no_truncate before truncate on public.market_sides
  for each statement execute function private.block_all_mutation();

alter table public.market_sides enable row level security;
create policy market_sides_read on public.market_sides for select to anon, authenticated using (true);
revoke all on table public.market_sides from public, anon, authenticated, service_role;
grant select on table public.market_sides to anon;
grant select on table public.market_sides to authenticated;
grant select on table public.market_sides to service_role;

-- Legacy compatibility: 'pet' -> pets, 'rave' -> people, 'shared' -> both.
create function private.market_sides_for_channel(p_channel public.market_channel) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(s.code order by s.sort_order), '{}'::text[])
  from public.market_sides s
  where p_channel = 'shared'::public.market_channel or s.legacy_channel = p_channel
$$;
create function private.legacy_channel_for_market_side(p_market_side text) returns public.market_channel
language sql stable set search_path = '' as $$
  select s.legacy_channel from public.market_sides s where s.code = p_market_side
$$;
revoke all on function private.market_sides_for_channel(public.market_channel) from public, anon, authenticated;
revoke all on function private.legacy_channel_for_market_side(text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Organization side participation (one current row per organization and side)
-------------------------------------------------------------------------------
create table public.organization_market_sides (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  market_side text not null references public.market_sides(code) on delete restrict,
  status text not null check (status in ('active','paused','ended')),
  first_activated_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  paused_at timestamptz,
  ended_at timestamptz,
  activated_by uuid not null references public.profiles(id),
  status_changed_by uuid not null references public.profiles(id),
  status_reason text check (status_reason is null or char_length(status_reason) between 1 and 500),
  revision integer not null default 1 check (revision > 0),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, market_side),
  constraint organization_market_sides_paused_shape check ((status = 'paused') = (paused_at is not null)),
  constraint organization_market_sides_ended_shape check ((status = 'ended') = (ended_at is not null)),
  constraint organization_market_sides_time_order check (status_changed_at >= first_activated_at)
);
create index organization_market_sides_side_status_idx on public.organization_market_sides(market_side, status);

-- Append-only participation history. One row per revision of a side row.
create table public.organization_market_side_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  market_side text not null,
  revision integer not null check (revision > 0),
  from_status text check (from_status in ('active','paused','ended')),
  to_status text not null check (to_status in ('active','paused','ended')),
  actor_id uuid not null references public.profiles(id),
  reason text check (reason is null or char_length(reason) between 1 and 500),
  is_demo boolean not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, market_side)
    references public.organization_market_sides(organization_id, market_side) on delete restrict,
  unique (organization_id, market_side, revision),
  check (from_status is distinct from to_status)
);

-- Shape, transitions, activation rules and demo state (derived from organization
-- flags; LC-0 dependency in the restricted notes). Runs for every writer,
-- including SECURITY DEFINER functions and direct database writers.
create function private.k2_guard_organization_market_side() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_org_demo boolean;
  v_org_status public.record_status;
  v_org_type public.organization_type;
  v_activating boolean;
begin
  select o.is_demo, o.status, o.organization_type into v_org_demo, v_org_status, v_org_type
  from public.organizations o where o.id = new.organization_id;
  if not found then
    raise exception 'Organization not found' using errcode = '23503';
  end if;

  -- Activation rules hold for every writer, not only the RPC (K2-D1).
  if tg_op = 'INSERT' then
    v_activating := new.status = 'active';
  else
    v_activating := new.status = 'active' and old.status <> 'active';
  end if;
  if v_activating then
    if v_org_status <> 'active' then
      raise exception 'Organization is not active' using errcode = '42501';
    end if;
    if v_org_type not in ('pet_business','rave_vendor') then
      raise exception 'Only business organizations can join a marketplace side' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'active' then
      raise exception 'A market side starts active' using errcode = '23514';
    end if;
    new.first_activated_at := now();
    new.status_changed_at := new.first_activated_at;
    new.paused_at := null;
    new.ended_at := null;
    new.activated_by := new.status_changed_by;
    new.revision := 1;
    new.is_demo := coalesce(v_org_demo, false);
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.market_side is distinct from old.market_side
     or new.first_activated_at is distinct from old.first_activated_at
     or new.activated_by is distinct from old.activated_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Market side identity and first activation are immutable' using errcode = '42501';
  end if;

  if new.status is not distinct from old.status then
    raise exception 'Only a status transition may change a market side' using errcode = '23514';
  end if;

  if not ((old.status = 'active' and new.status in ('paused','ended'))
       or (old.status = 'paused' and new.status in ('active','ended'))
       or (old.status = 'ended' and new.status = 'active')) then
    raise exception 'Market side transition % -> % is not allowed', old.status, new.status using errcode = '23514';
  end if;

  new.status_changed_at := greatest(now(), old.status_changed_at);
  new.paused_at := case when new.status = 'paused' then new.status_changed_at end;
  new.ended_at := case when new.status = 'ended' then new.status_changed_at end;
  new.revision := old.revision + 1;
  -- Demo state only ever promotes (false -> true), matching offer inheritance.
  new.is_demo := old.is_demo or coalesce(v_org_demo, false);
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.k2_guard_organization_market_side() from public, anon, authenticated;

create function private.k2_record_organization_market_side_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.organization_market_side_events(
    organization_id, market_side, revision, from_status, to_status, actor_id, reason, is_demo, created_at
  ) values (
    new.organization_id, new.market_side, new.revision,
    case when tg_op = 'UPDATE' then old.status end,
    new.status, new.status_changed_by, new.status_reason, new.is_demo, new.status_changed_at
  );
  return null;
end $$;
revoke all on function private.k2_record_organization_market_side_event() from public, anon, authenticated;

create trigger organization_market_sides_guard before insert or update on public.organization_market_sides
  for each row execute function private.k2_guard_organization_market_side();
create trigger organization_market_sides_history after insert or update on public.organization_market_sides
  for each row execute function private.k2_record_organization_market_side_event();
create trigger organization_market_sides_no_delete before delete on public.organization_market_sides
  for each row execute function private.block_all_mutation();
create trigger organization_market_sides_no_truncate before truncate on public.organization_market_sides
  for each statement execute function private.block_all_mutation();
create trigger organization_market_side_events_append_only before update or delete on public.organization_market_side_events
  for each row execute function private.block_all_mutation();
create trigger organization_market_side_events_no_truncate before truncate on public.organization_market_side_events
  for each statement execute function private.block_all_mutation();

alter table public.organization_market_sides enable row level security;
alter table public.organization_market_side_events enable row level security;
create policy organization_market_sides_member_read on public.organization_market_sides
  for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy organization_market_side_events_member_read on public.organization_market_side_events
  for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

-- Read-only to signed-in members; no anonymous access; writes only through the RPC.
revoke all on table public.organization_market_sides from public, anon, authenticated, service_role;
revoke all on table public.organization_market_side_events from public, anon, authenticated, service_role;
grant select on table public.organization_market_sides to authenticated;
grant select on table public.organization_market_sides to service_role;
grant select on table public.organization_market_side_events to authenticated;
grant select on table public.organization_market_side_events to service_role;
-- History rows are written only by the server trigger; no client sequence use (X1-21).
revoke all on sequence public.organization_market_side_events_id_seq from public, anon, authenticated, service_role;

-- Status helper for later definer functions (catalog guards, LC-8/LC-9).
create function private.organization_market_side_is_active(p_organization_id uuid, p_market_side text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.organization_market_sides s
    where s.organization_id = p_organization_id and s.market_side = p_market_side and s.status = 'active'
  )
$$;
revoke all on function private.organization_market_side_is_active(uuid, text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Owner/administrator RPC: activate, pause or end one side
-------------------------------------------------------------------------------
-- Idempotent by target state: repeating the same action is a no-op (changed=false)
-- and writes no history. Business organization kinds only (K2-D1); organization
-- status is checked on activation (its LC-0 dependency is in the restricted K2 notes).
create function public.set_organization_market_side(
  p_organization_id uuid,
  p_market_side text,
  p_action text,
  p_reason text default null
) returns table(result_status text, result_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
  v_row public.organization_market_sides;
  v_target text;
  v_from text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('activate','pause','end') then
    raise exception 'Unknown market side action' using errcode = '22023';
  end if;
  if not exists (select 1 from public.market_sides s where s.code = p_market_side) then
    raise exception 'Unknown market side' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;

  select o.* into v_org from public.organizations o where o.id = p_organization_id;
  if not found or not private.can_manage_org(p_organization_id) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;

  v_target := case p_action when 'activate' then 'active' when 'pause' then 'paused' else 'ended' end;

  if v_target = 'active' then
    if v_org.status <> 'active' then
      raise exception 'Organization is not active' using errcode = '42501';
    end if;
    if v_org.organization_type not in ('pet_business','rave_vendor') then
      raise exception 'Only business organizations can join a marketplace side' using errcode = '42501';
    end if;
  end if;

  select s.* into v_row from public.organization_market_sides s
  where s.organization_id = p_organization_id and s.market_side = p_market_side
  for update;

  if not found then
    if v_target <> 'active' then
      raise exception 'Market side is not active for this organization' using errcode = '22023';
    end if;
    insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by, status_reason)
    values (p_organization_id, p_market_side, 'active', v_uid, v_uid, v_reason)
    on conflict (organization_id, market_side) do nothing
    returning * into v_row;
    if not found then
      -- A concurrent first activation won; re-read and apply target-state semantics.
      select s.* into v_row from public.organization_market_sides s
      where s.organization_id = p_organization_id and s.market_side = p_market_side
      for update;
      if v_row.status = v_target then
        return query select v_row.status, v_row.revision, false;
        return;
      end if;
    else
      insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
      values (v_uid, 'organization_market_side.activate', 'organization', p_organization_id, 'success',
              jsonb_build_object('market_side', p_market_side, 'from', null, 'to', 'active', 'revision', v_row.revision));
      return query select v_row.status, v_row.revision, true;
      return;
    end if;
  end if;

  if v_row.status = v_target then
    return query select v_row.status, v_row.revision, false;
    return;
  end if;

  v_from := v_row.status;
  update public.organization_market_sides s
  set status = v_target, status_changed_by = v_uid, status_reason = v_reason
  where s.organization_id = p_organization_id and s.market_side = p_market_side
  returning s.* into v_row;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization_market_side.' || p_action, 'organization', p_organization_id, 'success',
          jsonb_build_object('market_side', p_market_side, 'from', v_from, 'to', v_target, 'revision', v_row.revision));
  return query select v_row.status, v_row.revision, true;
end $$;
revoke all on function public.set_organization_market_side(uuid, text, text, text) from public, anon;
grant execute on function public.set_organization_market_side(uuid, text, text, text) to authenticated;

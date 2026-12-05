-- K2 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- I01 / I02 / LC-5: business-owned catalog groups and product/service items.
--
-- * Separate from the first-party Store (public.store_products): no shared
--   table, key or function.
-- * Same tenant and same side are database constraints (composite keys to
--   organization_market_sides and to the group). Side STATUS is not provable by
--   a foreign key, so guard triggers require an active side (X1-06) and lock
--   the side row while checking it.
-- * Never deleted. Retirement keeps identity; restore returns an item to draft,
--   so an item never silently re-enters a future dynamic group scope.
-- * Every substantive change bumps `revision` and appends an immutable revision
--   row (item/version evidence for later claim snapshots, founder decision 3).
-- * Demo state is derived by the server from the organization and side flags and
--   is never client-supplied (its LC-0 dependency is in the restricted K2 notes).
-- * Create and update are separate RPCs. Update has no defaults: the caller
--   states every editable field and the revision it read (K2-D4).
-- * No offer scope, eligibility, public projection or claim change (LC-7/LC-9/
--   LC-10 deferred).

-------------------------------------------------------------------------------
-- 1. Tables
-------------------------------------------------------------------------------
create table public.catalog_item_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  market_side text not null,
  name text not null check (char_length(btrim(name)) between 1 and 80 and name = btrim(name)),
  taxonomy_category_id uuid references public.partner_categories(id),
  status text not null default 'active' check (status in ('active','retired')),
  sort_order integer not null default 0 check (sort_order between 0 and 10000),
  revision integer not null default 1 check (revision > 0),
  client_request_id uuid,
  request_hash text,
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  retired_at timestamptz,
  retired_by uuid references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, market_side)
    references public.organization_market_sides(organization_id, market_side) on delete restrict,
  unique (id, organization_id, market_side),
  unique (organization_id, client_request_id),
  constraint catalog_item_groups_retired_shape
    check ((status = 'retired') = (retired_at is not null) and (retired_at is null) = (retired_by is null)),
  constraint catalog_item_groups_request_shape
    check ((client_request_id is null) = (request_hash is null))
);
create unique index catalog_item_groups_active_name_uidx
  on public.catalog_item_groups(organization_id, market_side, lower(name)) where status = 'active';
create index catalog_item_groups_org_side_status_idx on public.catalog_item_groups(organization_id, market_side, status);

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  market_side text not null,
  item_group_id uuid,
  kind text not null default 'service' check (kind in ('product','service')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 120 and display_name = btrim(display_name)),
  status text not null default 'active' check (status in ('draft','active','retired')),
  taxonomy_category_id uuid references public.partner_categories(id),
  revision integer not null default 1 check (revision > 0),
  client_request_id uuid,
  request_hash text,
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  retired_at timestamptz,
  retired_by uuid references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, market_side)
    references public.organization_market_sides(organization_id, market_side) on delete restrict,
  foreign key (item_group_id, organization_id, market_side)
    references public.catalog_item_groups(id, organization_id, market_side) on delete restrict,
  unique (id, organization_id, market_side),
  unique (organization_id, client_request_id),
  constraint catalog_items_retired_shape
    check ((status = 'retired') = (retired_at is not null) and (retired_at is null) = (retired_by is null)),
  constraint catalog_items_request_shape
    check ((client_request_id is null) = (request_hash is null))
);
create index catalog_items_org_side_status_idx on public.catalog_items(organization_id, market_side, status);
create index catalog_items_group_idx on public.catalog_items(item_group_id) where item_group_id is not null;

-- Immutable revision history (append-only).
create table public.catalog_item_group_revisions (
  group_id uuid not null,
  revision integer not null check (revision > 0),
  organization_id uuid not null,
  market_side text not null,
  name text not null,
  taxonomy_category_id uuid,
  status text not null check (status in ('active','retired')),
  sort_order integer not null,
  changed_by uuid not null references public.profiles(id),
  is_demo boolean not null,
  recorded_at timestamptz not null default now(),
  primary key (group_id, revision),
  foreign key (group_id, organization_id, market_side)
    references public.catalog_item_groups(id, organization_id, market_side) on delete restrict
);

create table public.catalog_item_revisions (
  item_id uuid not null,
  revision integer not null check (revision > 0),
  organization_id uuid not null,
  market_side text not null,
  item_group_id uuid,
  kind text not null check (kind in ('product','service')),
  display_name text not null,
  status text not null check (status in ('draft','active','retired')),
  taxonomy_category_id uuid,
  changed_by uuid not null references public.profiles(id),
  is_demo boolean not null,
  recorded_at timestamptz not null default now(),
  primary key (item_id, revision),
  foreign key (item_id, organization_id, market_side)
    references public.catalog_items(id, organization_id, market_side) on delete restrict
);

-------------------------------------------------------------------------------
-- 2. Server-owned guards (apply to every writer)
-------------------------------------------------------------------------------
-- Locks the side row FOR SHARE so a concurrent pause or end waits for this
-- write (and vice versa), then reports whether the side is active and demo.
create function private.k2_lock_market_side(p_organization_id uuid, p_market_side text,
  out side_active boolean, out side_demo boolean)
language plpgsql set search_path = '' as $$
begin
  select s.status = 'active', s.is_demo into side_active, side_demo
  from public.organization_market_sides s
  where s.organization_id = p_organization_id and s.market_side = p_market_side
  for share;
  side_active := coalesce(side_active, false);
  side_demo := coalesce(side_demo, false);
end $$;
revoke all on function private.k2_lock_market_side(uuid, text) from public, anon, authenticated;

create function private.k2_guard_catalog_item_group() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_side_active boolean;
  v_side_demo boolean;
  v_org_demo boolean;
  v_changed boolean;
begin
  select o.is_demo into v_org_demo from public.organizations o where o.id = new.organization_id;
  select l.side_active, l.side_demo into v_side_active, v_side_demo
  from private.k2_lock_market_side(new.organization_id, new.market_side) l;

  if tg_op = 'INSERT' then
    if new.status <> 'active' then
      raise exception 'A catalog group starts active' using errcode = '23514';
    end if;
    if not v_side_active then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
    if new.taxonomy_category_id is not null
       and not private.k2_category_fits_side(new.taxonomy_category_id, new.market_side) then
      raise exception 'Discovery category is inactive or on another side' using errcode = '23514';
    end if;
    new.revision := 1;
    new.retired_at := null;
    new.retired_by := null;
    new.updated_by := new.created_by;
    new.is_demo := coalesce(v_org_demo, false) or v_side_demo;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.market_side is distinct from old.market_side
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.client_request_id is distinct from old.client_request_id
     or new.request_hash is distinct from old.request_hash then
    raise exception 'Catalog group identity, tenant, side and request are immutable' using errcode = '42501';
  end if;

  v_changed := new.name is distinct from old.name
    or new.taxonomy_category_id is distinct from old.taxonomy_category_id
    or new.sort_order is distinct from old.sort_order
    or new.status is distinct from old.status;
  if not v_changed then
    -- Nothing substantive changed: keep server-owned columns as they were.
    new.revision := old.revision;
    new.retired_at := old.retired_at;
    new.retired_by := old.retired_by;
    new.is_demo := old.is_demo;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
    return new;
  end if;

  -- A retired group is frozen. The only change allowed with a restore is
  -- remapping (or clearing) its discovery category, so a mapping retired in the
  -- meantime never traps the group.
  if old.status = 'retired' and (new.name is distinct from old.name
       or new.sort_order is distinct from old.sort_order
       or (new.status = 'retired' and new.taxonomy_category_id is distinct from old.taxonomy_category_id)) then
    raise exception 'A retired catalog group cannot be edited; restore it first' using errcode = '23514';
  end if;

  if new.status = 'retired' and old.status = 'active' then
    if new.name is distinct from old.name
       or new.taxonomy_category_id is distinct from old.taxonomy_category_id
       or new.sort_order is distinct from old.sort_order then
      raise exception 'Retire a catalog group without other changes' using errcode = '23514';
    end if;
    new.retired_at := now();
    new.retired_by := new.updated_by;
  elsif new.status = 'active' then
    -- Restore or edit: requires an active side.
    if not v_side_active then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
    if new.taxonomy_category_id is not null
       and (new.taxonomy_category_id is distinct from old.taxonomy_category_id or old.status = 'retired')
       and not private.k2_category_fits_side(new.taxonomy_category_id, new.market_side) then
      raise exception 'Discovery category is inactive or on another side' using errcode = '23514';
    end if;
    new.retired_at := null;
    new.retired_by := null;
  end if;

  new.revision := old.revision + 1;
  new.is_demo := old.is_demo or coalesce(v_org_demo, false) or v_side_demo;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.k2_guard_catalog_item_group() from public, anon, authenticated;

create function private.k2_guard_catalog_item() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_side_active boolean;
  v_side_demo boolean;
  v_org_demo boolean;
  v_group_status text;
  v_changed boolean;
  v_fields_changed boolean;
begin
  if tg_op = 'UPDATE' and (new.id is distinct from old.id
       or new.organization_id is distinct from old.organization_id
       or new.market_side is distinct from old.market_side) then
    raise exception 'Catalog item identity, tenant, side and request are immutable' using errcode = '42501';
  end if;
  select o.is_demo into v_org_demo from public.organizations o where o.id = new.organization_id;
  select l.side_active, l.side_demo into v_side_active, v_side_demo
  from private.k2_lock_market_side(new.organization_id, new.market_side) l;
  if new.item_group_id is not null then
    -- Lock the group so a concurrent retirement cannot interleave.
    -- Scoped to this tenant and side so other tenants' group ids are never probed.
    select g.status into v_group_status from public.catalog_item_groups g
    where g.id = new.item_group_id and g.organization_id = new.organization_id
      and g.market_side = new.market_side
    for share;
    if not found then
      raise exception 'Catalog group not found for this organization and side' using errcode = '23503';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft','active') then
      raise exception 'A catalog item starts as draft or active' using errcode = '23514';
    end if;
    if not v_side_active then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
    if new.item_group_id is not null and v_group_status is distinct from 'active' then
      raise exception 'A catalog item cannot join a retired group' using errcode = '23514';
    end if;
    if new.taxonomy_category_id is not null
       and not private.k2_category_fits_side(new.taxonomy_category_id, new.market_side) then
      raise exception 'Discovery category is inactive or on another side' using errcode = '23514';
    end if;
    new.revision := 1;
    new.retired_at := null;
    new.retired_by := null;
    new.updated_by := new.created_by;
    new.is_demo := coalesce(v_org_demo, false) or v_side_demo;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.market_side is distinct from old.market_side
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.client_request_id is distinct from old.client_request_id
     or new.request_hash is distinct from old.request_hash then
    raise exception 'Catalog item identity, tenant, side and request are immutable' using errcode = '42501';
  end if;

  v_fields_changed := new.display_name is distinct from old.display_name
    or new.kind is distinct from old.kind
    or new.item_group_id is distinct from old.item_group_id
    or new.taxonomy_category_id is distinct from old.taxonomy_category_id;
  v_changed := v_fields_changed or new.status is distinct from old.status;

  if not v_changed then
    new.revision := old.revision;
    new.retired_at := old.retired_at;
    new.retired_by := old.retired_by;
    new.is_demo := old.is_demo;
    new.updated_by := old.updated_by;
    new.updated_at := old.updated_at;
    return new;
  end if;

  if new.status is distinct from old.status then
    if not ((old.status = 'draft' and new.status in ('active','retired'))
         or (old.status = 'active' and new.status = 'retired')
         or (old.status = 'retired' and new.status = 'draft')) then
      raise exception 'Catalog item transition % -> % is not allowed', old.status, new.status using errcode = '23514';
    end if;
    if v_fields_changed then
      raise exception 'Change a catalog item status without other changes' using errcode = '23514';
    end if;
  end if;

  if old.status = 'retired' and new.status = 'retired' then
    raise exception 'A retired catalog item cannot be edited; restore it first' using errcode = '23514';
  end if;

  if new.status = 'retired' then
    new.retired_at := now();
    new.retired_by := new.updated_by;
  else
    -- Edits, activation and restore all require an active side.
    if old.status = 'retired' and new.status <> 'draft' then
      raise exception 'A retired catalog item is restored to draft' using errcode = '23514';
    end if;
    if not v_side_active then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
    if new.item_group_id is not null and v_group_status is distinct from 'active'
       and (new.item_group_id is distinct from old.item_group_id
            or (new.status = 'active' and old.status <> 'active')) then
      raise exception 'A catalog item cannot join or activate in a retired group' using errcode = '23514';
    end if;
    if new.kind is distinct from old.kind and old.status <> 'draft' then
      raise exception 'A catalog item kind can change only while draft' using errcode = '23514';
    end if;
    if new.taxonomy_category_id is not null
       and (new.taxonomy_category_id is distinct from old.taxonomy_category_id
            or (new.status = 'active' and old.status <> 'active'))
       and not private.k2_category_fits_side(new.taxonomy_category_id, new.market_side) then
      raise exception 'Discovery category is inactive or on another side' using errcode = '23514';
    end if;
    new.retired_at := null;
    new.retired_by := null;
  end if;

  new.revision := old.revision + 1;
  new.is_demo := old.is_demo or coalesce(v_org_demo, false) or v_side_demo;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.k2_guard_catalog_item() from public, anon, authenticated;

create function private.k2_record_catalog_item_group_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.revision <> old.revision then
    insert into public.catalog_item_group_revisions(
      group_id, revision, organization_id, market_side, name, taxonomy_category_id, status, sort_order,
      changed_by, is_demo, recorded_at
    ) values (
      new.id, new.revision, new.organization_id, new.market_side, new.name, new.taxonomy_category_id,
      new.status, new.sort_order, new.updated_by, new.is_demo, new.updated_at
    );
  end if;
  return null;
end $$;
revoke all on function private.k2_record_catalog_item_group_revision() from public, anon, authenticated;

create function private.k2_record_catalog_item_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.revision <> old.revision then
    insert into public.catalog_item_revisions(
      item_id, revision, organization_id, market_side, item_group_id, kind, display_name, status,
      taxonomy_category_id, changed_by, is_demo, recorded_at
    ) values (
      new.id, new.revision, new.organization_id, new.market_side, new.item_group_id, new.kind,
      new.display_name, new.status, new.taxonomy_category_id, new.updated_by, new.is_demo, new.updated_at
    );
  end if;
  return null;
end $$;
revoke all on function private.k2_record_catalog_item_revision() from public, anon, authenticated;

create trigger catalog_item_groups_guard before insert or update on public.catalog_item_groups
  for each row execute function private.k2_guard_catalog_item_group();
create trigger catalog_item_groups_history after insert or update on public.catalog_item_groups
  for each row execute function private.k2_record_catalog_item_group_revision();
create trigger catalog_items_guard before insert or update on public.catalog_items
  for each row execute function private.k2_guard_catalog_item();
create trigger catalog_items_history after insert or update on public.catalog_items
  for each row execute function private.k2_record_catalog_item_revision();

create trigger catalog_item_groups_no_delete before delete on public.catalog_item_groups
  for each row execute function private.block_all_mutation();
create trigger catalog_item_groups_no_truncate before truncate on public.catalog_item_groups
  for each statement execute function private.block_all_mutation();
create trigger catalog_items_no_delete before delete on public.catalog_items
  for each row execute function private.block_all_mutation();
create trigger catalog_items_no_truncate before truncate on public.catalog_items
  for each statement execute function private.block_all_mutation();
create trigger catalog_item_group_revisions_append_only before update or delete on public.catalog_item_group_revisions
  for each row execute function private.block_all_mutation();
create trigger catalog_item_group_revisions_no_truncate before truncate on public.catalog_item_group_revisions
  for each statement execute function private.block_all_mutation();
create trigger catalog_item_revisions_append_only before update or delete on public.catalog_item_revisions
  for each row execute function private.block_all_mutation();
create trigger catalog_item_revisions_no_truncate before truncate on public.catalog_item_revisions
  for each statement execute function private.block_all_mutation();

-------------------------------------------------------------------------------
-- 3. RLS and explicit grants: member read, no anonymous access, RPC-only writes
-------------------------------------------------------------------------------
alter table public.catalog_item_groups enable row level security;
alter table public.catalog_items enable row level security;
alter table public.catalog_item_group_revisions enable row level security;
alter table public.catalog_item_revisions enable row level security;

create policy catalog_item_groups_member_read on public.catalog_item_groups for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy catalog_items_member_read on public.catalog_items for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy catalog_item_group_revisions_member_read on public.catalog_item_group_revisions for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy catalog_item_revisions_member_read on public.catalog_item_revisions for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

revoke all on table public.catalog_item_groups from public, anon, authenticated, service_role;
revoke all on table public.catalog_items from public, anon, authenticated, service_role;
revoke all on table public.catalog_item_group_revisions from public, anon, authenticated, service_role;
revoke all on table public.catalog_item_revisions from public, anon, authenticated, service_role;
grant select on table public.catalog_item_groups to authenticated;
grant select on table public.catalog_item_groups to service_role;
grant select on table public.catalog_items to authenticated;
grant select on table public.catalog_items to service_role;
grant select on table public.catalog_item_group_revisions to authenticated;
grant select on table public.catalog_item_group_revisions to service_role;
grant select on table public.catalog_item_revisions to authenticated;
grant select on table public.catalog_item_revisions to service_role;

-------------------------------------------------------------------------------
-- 4. A category cannot gain a side while catalog records on another side map to it
-------------------------------------------------------------------------------
create function private.k2_guard_category_catalog_mappings() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.market_side is null and new.market_side is not null and (
       exists (select 1 from public.catalog_items i
               where i.taxonomy_category_id = new.id and i.market_side <> new.market_side)
    or exists (select 1 from public.catalog_item_groups g
               where g.taxonomy_category_id = new.id and g.market_side <> new.market_side)) then
    raise exception 'Catalog records on another side map to this category' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.k2_guard_category_catalog_mappings() from public, anon, authenticated;
create trigger partner_categories_k2_catalog_mappings before update of market_side on public.partner_categories
  for each row execute function private.k2_guard_category_catalog_mappings();

-------------------------------------------------------------------------------
-- 5. Scoped write RPCs (owner, administrator or publisher; platform admin via
--    private.can_manage_org). Not-found and not-authorized share one error so
--    other tenants' ids are not disclosed, and authorization happens before any
--    row lock. Create and update are separate RPCs: update has no defaults, so a
--    caller must state every editable field and the revision it read (K2-D4).
-------------------------------------------------------------------------------
create function public.create_catalog_item_group(
  p_organization_id uuid,
  p_market_side text,
  p_name text,
  p_taxonomy_category_id uuid default null,
  p_sort_order integer default 0,
  p_request_id uuid default null
) returns table(group_id uuid, group_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_sort integer := coalesce(p_sort_order, 0);
  v_hash text;
  v_row public.catalog_item_groups;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.can_manage_org(p_organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations o where o.id = p_organization_id and o.status = 'active') then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if p_request_id is not null then
    v_hash := md5(jsonb_build_object('side', p_market_side, 'name', v_name,
      'taxonomy', p_taxonomy_category_id, 'sort', v_sort)::text);
    select g.* into v_row from public.catalog_item_groups g
    where g.organization_id = p_organization_id and g.client_request_id = p_request_id;
    if found then
      if v_row.request_hash <> v_hash then
        raise exception 'Request id was already used with different details' using errcode = '22023';
      end if;
      return query select v_row.id, v_row.revision, false;
      return;
    end if;
  end if;
  insert into public.catalog_item_groups(
    organization_id, market_side, name, taxonomy_category_id, sort_order, client_request_id, request_hash,
    created_by, updated_by
  ) values (
    p_organization_id, p_market_side, v_name, p_taxonomy_category_id, v_sort, p_request_id, v_hash, v_uid, v_uid
  )
  on conflict (organization_id, client_request_id) do nothing
  returning * into v_row;
  if not found then
    -- A concurrent request with the same id won: return it if the details match.
    select g.* into v_row from public.catalog_item_groups g
    where g.organization_id = p_organization_id and g.client_request_id = p_request_id;
    if v_row.request_hash is distinct from v_hash then
      raise exception 'Request id was already used with different details' using errcode = '22023';
    end if;
    return query select v_row.id, v_row.revision, false;
    return;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'catalog_item_group.create', 'catalog_item_group', v_row.id, 'success',
          jsonb_build_object('organization_id', p_organization_id, 'market_side', p_market_side, 'revision', v_row.revision));
  return query select v_row.id, v_row.revision, true;
end $$;
revoke all on function public.create_catalog_item_group(uuid, text, text, uuid, integer, uuid) from public, anon;
grant execute on function public.create_catalog_item_group(uuid, text, text, uuid, integer, uuid) to authenticated;

create function public.update_catalog_item_group(
  p_group_id uuid,
  p_expected_revision integer,
  p_name text,
  p_taxonomy_category_id uuid,
  p_sort_order integer
) returns table(group_id uuid, group_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.catalog_item_groups;
  v_before integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.catalog_item_groups g join public.organizations o on o.id = g.organization_id
                 where g.id = p_group_id and o.status = 'active'
                   and private.can_manage_org(g.organization_id, array['owner','administrator','publisher'])) then
    raise exception 'Catalog group not found or not authorized' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_sort_order is null then
    raise exception 'An update states the expected revision and every editable field' using errcode = '22023';
  end if;
  select g.* into v_row from public.catalog_item_groups g where g.id = p_group_id for update;
  if p_expected_revision <> v_row.revision then
    raise exception 'Catalog group changed since it was read' using errcode = '40001';
  end if;
  v_before := v_row.revision;
  update public.catalog_item_groups g
  set name = btrim(coalesce(p_name, '')), taxonomy_category_id = p_taxonomy_category_id,
      sort_order = p_sort_order, updated_by = v_uid
  where g.id = p_group_id
  returning g.* into v_row;
  if v_row.revision <> v_before then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'catalog_item_group.update', 'catalog_item_group', v_row.id, 'success',
            jsonb_build_object('organization_id', v_row.organization_id, 'market_side', v_row.market_side, 'revision', v_row.revision));
  end if;
  return query select v_row.id, v_row.revision, v_row.revision <> v_before;
end $$;
revoke all on function public.update_catalog_item_group(uuid, integer, text, uuid, integer) from public, anon;
grant execute on function public.update_catalog_item_group(uuid, integer, text, uuid, integer) to authenticated;

create function public.set_catalog_item_group_status(
  p_group_id uuid,
  p_action text,
  p_reason text default null,
  p_remap_taxonomy boolean default false,
  p_taxonomy_category_id uuid default null
) returns table(group_status text, group_revision integer, changed boolean, active_item_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.catalog_item_groups;
  v_target text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('retire','restore') then
    raise exception 'Unknown catalog group action' using errcode = '22023';
  end if;
  if coalesce(p_remap_taxonomy, false) and p_action <> 'restore' then
    raise exception 'A category remap is only allowed with a restore' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;
  if not exists (select 1 from public.catalog_item_groups g where g.id = p_group_id
                 and private.can_manage_org(g.organization_id, array['owner','administrator','publisher'])) then
    raise exception 'Catalog group not found or not authorized' using errcode = '42501';
  end if;
  select g.* into v_row from public.catalog_item_groups g where g.id = p_group_id for update;
  if coalesce(p_remap_taxonomy, false) and v_row.status <> 'retired' then
    raise exception 'A category remap is only allowed when restoring a retired group' using errcode = '22023';
  end if;
  if p_action = 'restore' and not exists (
    select 1 from public.organizations o where o.id = v_row.organization_id and o.status = 'active') then
    raise exception 'Organization is not active' using errcode = '42501';
  end if;
  v_target := case p_action when 'retire' then 'retired' else 'active' end;
  select count(*)::integer into v_count from public.catalog_items i
  where i.item_group_id = v_row.id and i.status = 'active';
  if v_row.status = v_target then
    return query select v_row.status, v_row.revision, false, v_count;
    return;
  end if;
  update public.catalog_item_groups g
  set status = v_target, updated_by = v_uid,
      taxonomy_category_id = case when coalesce(p_remap_taxonomy, false) then p_taxonomy_category_id else g.taxonomy_category_id end
  where g.id = p_group_id returning g.* into v_row;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'catalog_item_group.' || p_action, 'catalog_item_group', v_row.id, 'success',
          jsonb_build_object('organization_id', v_row.organization_id, 'market_side', v_row.market_side,
                             'revision', v_row.revision, 'reason', v_reason, 'active_item_count', v_count,
                             'remapped_taxonomy', coalesce(p_remap_taxonomy, false)));
  return query select v_row.status, v_row.revision, true, v_count;
end $$;
revoke all on function public.set_catalog_item_group_status(uuid, text, text, boolean, uuid) from public, anon;
grant execute on function public.set_catalog_item_group_status(uuid, text, text, boolean, uuid) to authenticated;

create function public.create_catalog_item(
  p_organization_id uuid,
  p_market_side text,
  p_display_name text,
  p_kind text default 'service',
  p_item_group_id uuid default null,
  p_taxonomy_category_id uuid default null,
  p_initial_status text default 'active',
  p_request_id uuid default null
) returns table(item_id uuid, item_revision integer, item_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_display_name, ''));
  v_kind text := coalesce(p_kind, 'service');
  v_hash text;
  v_row public.catalog_items;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.can_manage_org(p_organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations o where o.id = p_organization_id and o.status = 'active') then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if coalesce(p_initial_status, '') not in ('draft','active') then
    raise exception 'A new catalog item is draft or active' using errcode = '22023';
  end if;
  if p_request_id is not null then
    v_hash := md5(jsonb_build_object('side', p_market_side, 'name', v_name, 'kind', v_kind,
      'group', p_item_group_id, 'taxonomy', p_taxonomy_category_id, 'status', p_initial_status)::text);
    select i.* into v_row from public.catalog_items i
    where i.organization_id = p_organization_id and i.client_request_id = p_request_id;
    if found then
      if v_row.request_hash <> v_hash then
        raise exception 'Request id was already used with different details' using errcode = '22023';
      end if;
      return query select v_row.id, v_row.revision, v_row.status, false;
      return;
    end if;
  end if;
  insert into public.catalog_items(
    organization_id, market_side, item_group_id, kind, display_name, status, taxonomy_category_id,
    client_request_id, request_hash, created_by, updated_by
  ) values (
    p_organization_id, p_market_side, p_item_group_id, v_kind, v_name, p_initial_status, p_taxonomy_category_id,
    p_request_id, v_hash, v_uid, v_uid
  )
  on conflict (organization_id, client_request_id) do nothing
  returning * into v_row;
  if not found then
    select i.* into v_row from public.catalog_items i
    where i.organization_id = p_organization_id and i.client_request_id = p_request_id;
    if v_row.request_hash is distinct from v_hash then
      raise exception 'Request id was already used with different details' using errcode = '22023';
    end if;
    return query select v_row.id, v_row.revision, v_row.status, false;
    return;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'catalog_item.create', 'catalog_item', v_row.id, 'success',
          jsonb_build_object('organization_id', p_organization_id, 'market_side', p_market_side,
                             'revision', v_row.revision, 'status', v_row.status));
  return query select v_row.id, v_row.revision, v_row.status, true;
end $$;
revoke all on function public.create_catalog_item(uuid, text, text, text, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.create_catalog_item(uuid, text, text, text, uuid, uuid, text, uuid) to authenticated;

create function public.update_catalog_item(
  p_item_id uuid,
  p_expected_revision integer,
  p_display_name text,
  p_kind text,
  p_item_group_id uuid,
  p_taxonomy_category_id uuid
) returns table(item_id uuid, item_revision integer, item_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.catalog_items;
  v_before integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.catalog_items i join public.organizations o on o.id = i.organization_id
                 where i.id = p_item_id and o.status = 'active'
                   and private.can_manage_org(i.organization_id, array['owner','administrator','publisher'])) then
    raise exception 'Catalog item not found or not authorized' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_kind is null then
    raise exception 'An update states the expected revision and every editable field' using errcode = '22023';
  end if;
  select i.* into v_row from public.catalog_items i where i.id = p_item_id for update;
  if p_expected_revision <> v_row.revision then
    raise exception 'Catalog item changed since it was read' using errcode = '40001';
  end if;
  v_before := v_row.revision;
  update public.catalog_items i
  set display_name = btrim(coalesce(p_display_name, '')), kind = p_kind, item_group_id = p_item_group_id,
      taxonomy_category_id = p_taxonomy_category_id, updated_by = v_uid
  where i.id = p_item_id
  returning i.* into v_row;
  if v_row.revision <> v_before then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'catalog_item.update', 'catalog_item', v_row.id, 'success',
            jsonb_build_object('organization_id', v_row.organization_id, 'market_side', v_row.market_side, 'revision', v_row.revision));
  end if;
  return query select v_row.id, v_row.revision, v_row.status, v_row.revision <> v_before;
end $$;
revoke all on function public.update_catalog_item(uuid, integer, text, text, uuid, uuid) from public, anon;
grant execute on function public.update_catalog_item(uuid, integer, text, text, uuid, uuid) to authenticated;

create function public.set_catalog_item_status(
  p_item_id uuid,
  p_action text,
  p_reason text default null
) returns table(item_status text, item_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.catalog_items;
  v_target text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_from text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('activate','retire','restore') then
    raise exception 'Unknown catalog item action' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;
  if not exists (select 1 from public.catalog_items i where i.id = p_item_id
                 and private.can_manage_org(i.organization_id, array['owner','administrator','publisher'])) then
    raise exception 'Catalog item not found or not authorized' using errcode = '42501';
  end if;
  select i.* into v_row from public.catalog_items i where i.id = p_item_id for update;
  if p_action <> 'retire' and not exists (
    select 1 from public.organizations o where o.id = v_row.organization_id and o.status = 'active') then
    raise exception 'Organization is not active' using errcode = '42501';
  end if;
  v_target := case p_action when 'activate' then 'active' when 'retire' then 'retired' else 'draft' end;
  if v_row.status = v_target
     or (p_action = 'restore' and v_row.status <> 'retired') then
    return query select v_row.status, v_row.revision, false;
    return;
  end if;
  v_from := v_row.status;
  update public.catalog_items i set status = v_target, updated_by = v_uid
  where i.id = p_item_id returning i.* into v_row;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'catalog_item.' || p_action, 'catalog_item', v_row.id, 'success',
          jsonb_build_object('organization_id', v_row.organization_id, 'market_side', v_row.market_side,
                             'from', v_from, 'to', v_target, 'revision', v_row.revision, 'reason', v_reason));
  return query select v_row.status, v_row.revision, true;
end $$;
revoke all on function public.set_catalog_item_status(uuid, text, text) from public, anon;
grant execute on function public.set_catalog_item_status(uuid, text, text) to authenticated;

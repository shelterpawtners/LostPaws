-- M1 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation. Built on the K2
-- catalog (dc18164) and validated with L3 (b157994) and #345 (d68f931).
--
-- O14 / O04 (B1 LC-2, LC-7): immutable offer side binding and offer-version
-- applicability scope.
--
-- Additive only:
--   * existing offers are NOT bound, converted or backfilled, and every existing
--     RPC, policy and grant on offers, offer_versions and offer_claims is unchanged;
--   * the new rows are written by no client and no RPC in this packet (no builder,
--     publish, public projection or claim change);
--   * the only effect on an existing table is for offers that are explicitly
--     bound here: their tenant and channel can no longer change (founder
--     direction 5, 2026-12-05), and their frozen version terms cannot be edited.
--
-- Founder directions applied (#253 comments 7403370843 and 7432769904):
--   * a side never changes on an offer, drafts included; duplication makes a new
--     offer identity (the binding row is insert-only);
--   * a group scope stores a group reference, not a member list, so membership
--     stays dynamic (evaluated over active items, see private.m1_scope_covers_item);
--   * restoring a retired group never silently reconnects an affected offer: a
--     confirmation newer than the retirement is required;
--   * group retirement effects on live offers and claims stay deferred.

-------------------------------------------------------------------------------
-- 1. Additive keys on existing tables (no behavior change for unbound rows)
-------------------------------------------------------------------------------
-- Composite targets so the tenant, channel and version relationships below are
-- foreign keys rather than trigger checks.
create unique index offers_id_org_channel_uidx on public.offers(id, organization_id, channel);
create unique index offer_versions_id_offer_uidx on public.offer_versions(id, offer_id);
create unique index market_sides_code_channel_uidx on public.market_sides(code, legacy_channel);

-------------------------------------------------------------------------------
-- 2. Offer side binding (O14): one immutable side per bound offer
-------------------------------------------------------------------------------
create table public.offer_market_sides (
  offer_id uuid primary key,
  organization_id uuid not null,
  market_side text not null,
  legacy_channel public.market_channel not null,
  bound_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  -- Same tenant and same channel as the offer. RESTRICT on update makes the
  -- offer's tenant and channel immutable once bound.
  foreign key (offer_id, organization_id, legacy_channel)
    references public.offers(id, organization_id, channel) on update restrict on delete restrict,
  -- The side must map to the offer's legacy channel ('shared' maps to no side).
  foreign key (market_side, legacy_channel)
    references public.market_sides(code, legacy_channel) on update restrict on delete restrict,
  -- The organization takes part on that side.
  foreign key (organization_id, market_side)
    references public.organization_market_sides(organization_id, market_side) on update restrict on delete restrict,
  unique (offer_id, organization_id, market_side)
);
create index offer_market_sides_org_side_idx on public.offer_market_sides(organization_id, market_side);

-- Locks the version row so a concurrent publish waits for (or blocks) the edit,
-- then reports whether the version is still an unpublished draft.
create function private.m1_lock_offer_version_editable(p_offer_version_id uuid) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_editable boolean;
begin
  select v.status = 'draft' and v.published_at is null into v_editable
  from public.offer_versions v where v.id = p_offer_version_id
  for share;
  return coalesce(v_editable, false);
end $$;
revoke all on function private.m1_lock_offer_version_editable(uuid) from public, anon, authenticated;

create function private.m1_guard_offer_market_side() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_side_active boolean;
  v_side_demo boolean;
  v_offer_demo boolean;
  v_org_demo boolean;
begin
  select o.is_demo into v_offer_demo from public.offers o where o.id = new.offer_id for share;
  select o.is_demo into v_org_demo from public.organizations o where o.id = new.organization_id;
  select l.side_active, l.side_demo into v_side_active, v_side_demo
  from private.k2_lock_market_side(new.organization_id, new.market_side) l;
  if not v_side_active then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;
  new.is_demo := coalesce(v_offer_demo, false) or coalesce(v_org_demo, false) or v_side_demo;
  new.created_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_offer_market_side() from public, anon, authenticated;

create trigger offer_market_sides_guard before insert on public.offer_market_sides
  for each row execute function private.m1_guard_offer_market_side();
-- A side is never changed or removed, drafts included (founder direction 5).
create trigger offer_market_sides_immutable before update or delete on public.offer_market_sides
  for each row execute function private.block_all_mutation();
create trigger offer_market_sides_no_truncate before truncate on public.offer_market_sides
  for each statement execute function private.block_all_mutation();

-- Frozen versions of bound offers keep their terms: only the lifecycle columns
-- that the existing state RPC writes may change, and the version cannot return
-- to an editable draft. Unbound (all existing) offers are not affected.
create function private.m1_guard_bound_offer_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.offer_market_sides b where b.offer_id = old.offer_id) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if old.status = 'draft' and old.published_at is null then
    if tg_op = 'UPDATE' and new.offer_id is distinct from old.offer_id then
      raise exception 'A version of a bound offer cannot move to another offer' using errcode = '42501';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'A published version of a bound offer cannot be deleted' using errcode = '42501';
  end if;
  if (to_jsonb(new) - array['status','published_at']) is distinct from (to_jsonb(old) - array['status','published_at'])
     or new.status = 'draft'
     or (old.published_at is not null and new.published_at is distinct from old.published_at) then
    raise exception 'Published terms of a bound offer version are immutable; create a new version' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.m1_guard_bound_offer_version() from public, anon, authenticated;

create trigger offer_versions_m1_bound_terms before update or delete on public.offer_versions
  for each row execute function private.m1_guard_bound_offer_version();

-------------------------------------------------------------------------------
-- 3. Offer-version scope (O04): all, one group, or one or more items
-------------------------------------------------------------------------------
-- 'all'   = every product and service of the business on that side.
-- 'group' = one business-owned catalog group; covers its items that are active
--           when evaluated (dynamic membership, founder direction 3 of 7403370843).
-- 'items' = explicit items; one row is "one item", several rows are "several".
create table public.offer_version_scopes (
  offer_version_id uuid primary key,
  offer_id uuid not null,
  organization_id uuid not null,
  market_side text not null,
  scope_kind text not null check (scope_kind in ('all','group','items')),
  item_group_id uuid,
  item_group_revision integer,
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (offer_version_id, offer_id)
    references public.offer_versions(id, offer_id) on update restrict on delete restrict,
  foreign key (offer_id, organization_id, market_side)
    references public.offer_market_sides(offer_id, organization_id, market_side) on update restrict on delete restrict,
  foreign key (item_group_id, organization_id, market_side)
    references public.catalog_item_groups(id, organization_id, market_side) on update restrict on delete restrict,
  -- The group revision the scope was written against (immutable K2 history).
  foreign key (item_group_id, item_group_revision)
    references public.catalog_item_group_revisions(group_id, revision) on update restrict on delete restrict,
  unique (offer_version_id, organization_id, market_side, scope_kind),
  unique (offer_version_id, scope_kind),
  unique (offer_version_id, item_group_id),
  constraint offer_version_scopes_group_shape check ((scope_kind = 'group') = (item_group_id is not null)),
  constraint offer_version_scopes_group_revision_shape check ((item_group_id is null) = (item_group_revision is null))
);
create index offer_version_scopes_group_idx on public.offer_version_scopes(item_group_id) where item_group_id is not null;
create index offer_version_scopes_offer_idx on public.offer_version_scopes(offer_id);

create table public.offer_version_scope_items (
  offer_version_id uuid not null,
  item_id uuid not null,
  organization_id uuid not null,
  market_side text not null,
  scope_kind text not null default 'items' check (scope_kind = 'items'),
  item_revision integer not null,
  created_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (offer_version_id, item_id),
  -- Items attach only to an 'items' scope of the same tenant and side.
  foreign key (offer_version_id, organization_id, market_side, scope_kind)
    references public.offer_version_scopes(offer_version_id, organization_id, market_side, scope_kind)
    on update restrict on delete restrict,
  foreign key (item_id, organization_id, market_side)
    references public.catalog_items(id, organization_id, market_side) on update restrict on delete restrict,
  -- The item revision (and so its label) the scope was written against.
  foreign key (item_id, item_revision)
    references public.catalog_item_revisions(item_id, revision) on update restrict on delete restrict
);
create index offer_version_scope_items_item_idx on public.offer_version_scope_items(item_id);

-- Restoring a retired group never silently reconnects an affected offer
-- (founder direction 4, 2026-12-05). A confirmation records that a person
-- reviewed the offer against the restored group revision. Append-only.
create table public.offer_version_scope_group_confirmations (
  id bigint generated always as identity primary key,
  offer_version_id uuid not null,
  item_group_id uuid not null,
  group_revision integer not null,
  organization_id uuid not null,
  market_side text not null,
  confirmed_by uuid not null references public.profiles(id),
  reason text check (reason is null or char_length(btrim(reason)) between 1 and 500),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (offer_version_id, item_group_id)
    references public.offer_version_scopes(offer_version_id, item_group_id) on update restrict on delete restrict,
  foreign key (item_group_id, organization_id, market_side)
    references public.catalog_item_groups(id, organization_id, market_side) on update restrict on delete restrict,
  foreign key (item_group_id, group_revision)
    references public.catalog_item_group_revisions(group_id, revision) on update restrict on delete restrict,
  unique (offer_version_id, group_revision)
);

-------------------------------------------------------------------------------
-- 4. Guards (apply to every writer, including future definer RPCs)
-------------------------------------------------------------------------------
create function private.m1_guard_offer_version_scope() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_binding_demo boolean;
  v_side_active boolean;
  v_side_demo boolean;
  v_group_status text;
  v_group_revision integer;
begin
  if tg_op <> 'INSERT' then
    if not private.m1_lock_offer_version_editable(old.offer_version_id) then
      raise exception 'The scope of a published or non-draft offer version is immutable' using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.offer_version_id is distinct from old.offer_version_id
       or new.offer_id is distinct from old.offer_id
       or new.organization_id is distinct from old.organization_id
       or new.market_side is distinct from old.market_side
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at then
      raise exception 'Scope version, offer, tenant and side are immutable' using errcode = '42501';
    end if;
  elsif not private.m1_lock_offer_version_editable(new.offer_version_id) then
    raise exception 'A scope can be written only on an unpublished draft version' using errcode = '42501';
  end if;

  select l.side_active, l.side_demo into v_side_active, v_side_demo
  from private.k2_lock_market_side(new.organization_id, new.market_side) l;
  if not v_side_active then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;

  if new.item_group_id is not null then
    select g.status, g.revision into v_group_status, v_group_revision
    from public.catalog_item_groups g
    where g.id = new.item_group_id and g.organization_id = new.organization_id and g.market_side = new.market_side
    for share;
    if not found then
      raise exception 'Catalog group not found for this organization and side' using errcode = '23503';
    end if;
    if v_group_status <> 'active' then
      raise exception 'An offer scope cannot use a retired catalog group' using errcode = '23514';
    end if;
    -- Server-owned: the revision is always the group's current one.
    new.item_group_revision := v_group_revision;
  else
    new.item_group_revision := null;
  end if;

  select b.is_demo into v_binding_demo from public.offer_market_sides b where b.offer_id = new.offer_id;
  new.is_demo := coalesce(v_binding_demo, false) or v_side_demo;
  if tg_op = 'INSERT' then
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_offer_version_scope() from public, anon, authenticated;

create function private.m1_guard_offer_version_scope_item() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_item_status text;
  v_item_revision integer;
  v_scope_demo boolean;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Scope items are added or removed, never edited' using errcode = '42501';
  end if;
  if not private.m1_lock_offer_version_editable(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end) then
    raise exception 'The scope of a published or non-draft offer version is immutable' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  select i.status, i.revision into v_item_status, v_item_revision
  from public.catalog_items i
  where i.id = new.item_id and i.organization_id = new.organization_id and i.market_side = new.market_side
  for share;
  if not found then
    raise exception 'Catalog item not found for this organization and side' using errcode = '23503';
  end if;
  if v_item_status = 'retired' then
    raise exception 'An offer scope cannot include a retired catalog item' using errcode = '23514';
  end if;
  select s.is_demo into v_scope_demo from public.offer_version_scopes s where s.offer_version_id = new.offer_version_id;
  new.item_revision := v_item_revision;
  new.is_demo := coalesce(v_scope_demo, false);
  new.created_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_offer_version_scope_item() from public, anon, authenticated;

create function private.m1_guard_scope_group_confirmation() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_group_status text;
  v_group_revision integer;
  v_scope_demo boolean;
begin
  select g.status, g.revision into v_group_status, v_group_revision
  from public.catalog_item_groups g
  where g.id = new.item_group_id and g.organization_id = new.organization_id and g.market_side = new.market_side
  for share;
  if not found then
    raise exception 'Catalog group not found for this organization and side' using errcode = '23503';
  end if;
  if v_group_status <> 'active' or new.group_revision <> v_group_revision then
    raise exception 'A reconnection is confirmed only against the current active group revision' using errcode = '23514';
  end if;
  select s.is_demo into v_scope_demo from public.offer_version_scopes s where s.offer_version_id = new.offer_version_id;
  new.is_demo := coalesce(v_scope_demo, false);
  new.created_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_scope_group_confirmation() from public, anon, authenticated;

create trigger offer_version_scopes_guard before insert or update or delete on public.offer_version_scopes
  for each row execute function private.m1_guard_offer_version_scope();
create trigger offer_version_scopes_no_truncate before truncate on public.offer_version_scopes
  for each statement execute function private.block_all_mutation();
create trigger offer_version_scope_items_guard before insert or update or delete on public.offer_version_scope_items
  for each row execute function private.m1_guard_offer_version_scope_item();
create trigger offer_version_scope_items_no_truncate before truncate on public.offer_version_scope_items
  for each statement execute function private.block_all_mutation();
create trigger offer_version_scope_group_confirmations_guard before insert on public.offer_version_scope_group_confirmations
  for each row execute function private.m1_guard_scope_group_confirmation();
create trigger offer_version_scope_group_confirmations_append_only before update or delete on public.offer_version_scope_group_confirmations
  for each row execute function private.block_all_mutation();
create trigger offer_version_scope_group_confirmations_no_truncate before truncate on public.offer_version_scope_group_confirmations
  for each statement execute function private.block_all_mutation();

-------------------------------------------------------------------------------
-- 5. Reference evaluation rules (private, not granted, not called by any live
--    path). They record the approved rules so a later claim packet reuses them.
-------------------------------------------------------------------------------
-- Group scope state: 'connected', 'group_retired' or 'reconnection_required'.
-- Null when the version has no group scope. A retirement newer than both the
-- scope's own revision and the latest confirmation requires a new confirmation.
create function private.m1_group_scope_state(p_offer_version_id uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when g.status <> 'active' then 'group_retired'
    when exists (
      select 1 from public.catalog_item_group_revisions r
      where r.group_id = s.item_group_id and r.status = 'retired'
        and r.revision > greatest(s.item_group_revision, coalesce((
          select max(c.group_revision) from public.offer_version_scope_group_confirmations c
          where c.offer_version_id = s.offer_version_id and c.item_group_id = s.item_group_id), 0))
    ) then 'reconnection_required'
    else 'connected'
  end
  from public.offer_version_scopes s
  join public.catalog_item_groups g on g.id = s.item_group_id
  where s.offer_version_id = p_offer_version_id and s.scope_kind = 'group'
$$;
revoke all on function private.m1_group_scope_state(uuid) from public, anon, authenticated;

-- Fail closed: an item is covered only if it is active, on the offer's tenant and
-- side, and the side is active. 'group' covers the group's currently active
-- items, including ones added or activated later; a restored item returns as
-- draft (K2) and so is never covered until explicitly activated. Nothing ever
-- widens to 'all'.
create function private.m1_scope_covers_item(p_offer_version_id uuid, p_item_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select case s.scope_kind
      when 'all' then true
      when 'group' then i.item_group_id = s.item_group_id
                        and private.m1_group_scope_state(s.offer_version_id) = 'connected'
      when 'items' then exists (select 1 from public.offer_version_scope_items si
                                where si.offer_version_id = s.offer_version_id and si.item_id = i.id)
      else false
    end
    from public.offer_version_scopes s
    join public.catalog_items i
      on i.id = p_item_id and i.organization_id = s.organization_id and i.market_side = s.market_side
    where s.offer_version_id = p_offer_version_id
      and i.status = 'active'
      and private.organization_market_side_is_active(s.organization_id, s.market_side)
  ), false)
$$;
revoke all on function private.m1_scope_covers_item(uuid, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 6. RLS and explicit grants: tenant member read, no anonymous access, no client
--    writes (no writer exists in this packet).
-------------------------------------------------------------------------------
alter table public.offer_market_sides enable row level security;
alter table public.offer_version_scopes enable row level security;
alter table public.offer_version_scope_items enable row level security;
alter table public.offer_version_scope_group_confirmations enable row level security;

create policy offer_market_sides_member_read on public.offer_market_sides for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy offer_version_scopes_member_read on public.offer_version_scopes for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy offer_version_scope_items_member_read on public.offer_version_scope_items for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy offer_version_scope_group_confirmations_member_read on public.offer_version_scope_group_confirmations
  for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

revoke all on table public.offer_market_sides from public, anon, authenticated, service_role;
revoke all on table public.offer_version_scopes from public, anon, authenticated, service_role;
revoke all on table public.offer_version_scope_items from public, anon, authenticated, service_role;
revoke all on table public.offer_version_scope_group_confirmations from public, anon, authenticated, service_role;
grant select on table public.offer_market_sides to authenticated;
grant select on table public.offer_market_sides to service_role;
grant select on table public.offer_version_scopes to authenticated;
grant select on table public.offer_version_scopes to service_role;
grant select on table public.offer_version_scope_items to authenticated;
grant select on table public.offer_version_scope_items to service_role;
grant select on table public.offer_version_scope_group_confirmations to authenticated;
grant select on table public.offer_version_scope_group_confirmations to service_role;
revoke all on sequence public.offer_version_scope_group_confirmations_id_seq from public, anon, authenticated, service_role;

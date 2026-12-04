-- K2 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- B09 / LC-4 safe additive core: side-aware platform discovery taxonomy.
--
-- Platform discovery taxonomy (partner_categories) stays separate from
-- business-owned catalog groups (catalog_item_groups, next migration).
--
-- Compatibility:
--   * existing category ids, codes, labels, hierarchy and is_active values are
--     unchanged; every existing category stays unscoped (market_side null);
--   * no new category is seeded: the People core labels and the Pets mapping
--     of existing codes still need owner confirmation (B1-OD-14);
--   * existing organization_categories rows keep today's behavior; the new
--     one-primary rule applies only to side-scoped assignments, which cannot
--     exist before this migration, so no existing row can violate it;
--   * before any side-scoped category is seeded, category saves must become
--     atomic (LC-11): today's editor deletes and re-inserts assignments, and a
--     re-insert counts as a new assignment that needs an active side;
--   * the public directory label filter and existing grants/policies are unchanged.
-- Deferred: subcategory mappings, custom category requests (B10), neutral
-- organization kind, any legacy-wide one-primary constraint.

alter table public.partner_categories
  add column market_side text references public.market_sides(code),
  add column replaced_by_id uuid references public.partner_categories(id);

alter table public.partner_categories
  add constraint partner_categories_replacement_shape
  check (replaced_by_id is null or (replaced_by_id <> id and not is_active));

alter table public.organization_categories
  add column market_side text references public.market_sides(code);

create index partner_categories_side_idx on public.partner_categories(market_side) where market_side is not null;
create index organization_categories_side_idx on public.organization_categories(organization_id, market_side) where market_side is not null;
create unique index organization_one_primary_category_per_side
  on public.organization_categories(organization_id, market_side)
  where is_primary and market_side is not null;

-- Category reference guard: codes never change; a side, once set, never changes;
-- the hierarchy and replacement mapping stay within one side.
create function private.k2_guard_partner_category() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_parent_side text;
  v_parent_found boolean := false;
  v_replacement public.partner_categories;
begin
  if tg_op = 'UPDATE' then
    if new.code is distinct from old.code then
      raise exception 'Category codes are stable identifiers and cannot be renamed' using errcode = '42501';
    end if;
    if old.market_side is not null and new.market_side is distinct from old.market_side then
      raise exception 'A category side cannot change once set' using errcode = '42501';
    end if;
    if old.market_side is null and new.market_side is not null then
      -- Scoping an assigned category must be a reviewed migration that also
      -- reconciles organization_categories.market_side and the per-side primary rule.
      if exists (select 1 from public.organization_categories oc where oc.category_id = new.id) then
        raise exception 'An assigned category needs a reviewed scoping migration' using errcode = '42501';
      end if;
      if exists (select 1 from public.partner_categories c
                 where c.replaced_by_id = new.id and c.market_side is distinct from new.market_side) then
        raise exception 'Categories replaced by this one must share its side' using errcode = '23514';
      end if;
      -- Catalog mappings (created in the catalog migration) must already be on this side.
      if to_regclass('public.catalog_items') is not null and (
           exists (select 1 from public.catalog_items i
                   where i.taxonomy_category_id = new.id and i.market_side <> new.market_side)
        or exists (select 1 from public.catalog_item_groups g
                   where g.taxonomy_category_id = new.id and g.market_side <> new.market_side)) then
        raise exception 'Catalog records on another side map to this category' using errcode = '23514';
      end if;
      if exists (select 1 from public.partner_categories c
                 where c.parent_id = new.id and c.market_side is distinct from new.market_side) then
        raise exception 'Child categories must share the parent side' using errcode = '23514';
      end if;
    end if;
  end if;

  if new.parent_id is not null then
    select c.market_side, true into v_parent_side, v_parent_found
    from public.partner_categories c where c.id = new.parent_id;
    if v_parent_found and v_parent_side is not null and new.market_side is distinct from v_parent_side then
      raise exception 'A child category must use its parent side' using errcode = '23514';
    end if;
  end if;

  if new.replaced_by_id is not null
     and (tg_op = 'INSERT' or new.replaced_by_id is distinct from old.replaced_by_id) then
    select c.* into v_replacement from public.partner_categories c where c.id = new.replaced_by_id;
    if not found or not v_replacement.is_active then
      raise exception 'A replacement category must be active' using errcode = '23514';
    end if;
    if v_replacement.market_side is distinct from new.market_side then
      raise exception 'A replacement category must use the same side' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.k2_guard_partner_category() from public, anon, authenticated;

create trigger partner_categories_k2_guard before insert or update on public.partner_categories
  for each row execute function private.k2_guard_partner_category();

-- Assignment checks. The side is always copied from the category (never client
-- supplied). New assignments of side-scoped categories require an active
-- category and active participation on that side; both rows are locked so a
-- concurrent pause or retirement cannot interleave. Unscoped (legacy)
-- categories keep today's behavior.
--
-- Owners write organization_categories directly under RLS (org_categories_manage),
-- and BEFORE triggers run before the RLS WITH CHECK. To avoid disclosing another
-- organization's side status, the trigger (invoker) lets RLS reject any client
-- write the caller is not authorized for, and the definer resolver authorizes
-- signed-in callers again before reading anything.
create function private.k2_resolve_category_assignment(
  p_organization_id uuid, p_category_id uuid, p_new_assignment boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_category public.partner_categories;
  v_side_status text;
begin
  if (select auth.uid()) is not null
     and not private.can_manage_org(p_organization_id, array['owner','administrator']) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  select c.* into v_category from public.partner_categories c where c.id = p_category_id for share;
  if not found then
    raise exception 'Category not found' using errcode = '23503';
  end if;
  if p_new_assignment and v_category.market_side is not null then
    if not v_category.is_active then
      raise exception 'A retired category cannot be newly assigned' using errcode = '23514';
    end if;
    select s.status into v_side_status from public.organization_market_sides s
    where s.organization_id = p_organization_id and s.market_side = v_category.market_side
    for share;
    if v_side_status is distinct from 'active' then
      raise exception 'The organization is not active on this category side' using errcode = '23514';
    end if;
  end if;
  return v_category.market_side;
end $$;
revoke all on function private.k2_resolve_category_assignment(uuid, uuid, boolean) from public, anon, authenticated;
-- Owners' direct writes run the trigger as the signed-in role, which must be able
-- to call the resolver; the resolver re-authorizes and discloses nothing to others.
grant execute on function private.k2_resolve_category_assignment(uuid, uuid, boolean) to authenticated;

create function private.k2_guard_organization_category() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_new_assignment boolean;
begin
  -- Client roles the policy will reject get the standard RLS error, before any lookup.
  if current_user = 'anon' then
    return new;
  end if;
  if current_user = 'authenticated'
     and not private.can_manage_org(new.organization_id, array['owner','administrator']) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_new_assignment := true;
  else
    v_new_assignment := new.category_id is distinct from old.category_id
      or new.organization_id is distinct from old.organization_id;
  end if;
  new.market_side := private.k2_resolve_category_assignment(new.organization_id, new.category_id, v_new_assignment);
  return new;
end $$;
revoke all on function private.k2_guard_organization_category() from public, anon, authenticated;

create trigger organization_categories_k2_side_guard before insert or update on public.organization_categories
  for each row execute function private.k2_guard_organization_category();

-- Discovery taxonomy helper for catalog guards: a category may be mapped by a
-- side-scoped record when it is active and either unscoped or on the same side.
create function private.k2_category_fits_side(p_category_id uuid, p_market_side text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.partner_categories c
    where c.id = p_category_id and c.is_active
      and (c.market_side is null or c.market_side = p_market_side)
  )
$$;
revoke all on function private.k2_category_fits_side(uuid, text) from public, anon, authenticated;

-- N1 M1 SUCCESSOR (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- Fixes the defects confirmed by the independent N1 review of M1 (9275a4f).
-- Every change applies only to offers explicitly bound by M1; unbound
-- (existing) offers keep today's behavior. Group retirement semantics stay
-- deferred and every founder direction is kept.
--
--   R1  Merchant acknowledgement freshness compared transaction start times.
--       Now any change to a version's benefits, scope or scope items, or to a
--       bound draft version's own terms, clears the acknowledgement in the same
--       transaction, so it must be given again after the last change.
--   R2  Concurrent edits of the two tiers could commit an inconsistent pair.
--       Every benefit write now updates the version's policy row, which
--       serializes all benefit writes of one version (and a REPEATABLE READ
--       writer fails with a serialization error instead of skewing).
--   R3  Any update of a draft group scope moved its revision anchor and so
--       reconnected a restored group silently. The anchor now moves only when
--       the scope's group or kind changes.
--   R4  The bound-version guard missed inserts of non-draft versions, moves of
--       a version into a bound offer, and client-chosen publication times.
--   R5  Offer locations and eligibility rules of a frozen bound version stayed
--       editable.
--   R6  Claim evidence could cite an older "active" revision. Evidence now
--       cites the current group and item revisions and a connected group scope.
--   R7  Only binding and scope writes required an active side; benefit,
--       policy, scope-item and confirmation writes now do too.
--   R8  Demo state was frozen at bind time; every M1 row now derives it from
--       the current offer, organization, side and binding (promote only).
--   R9  A doubled pair could freeze different revisions of the same free item.
-- Recorded but not changed here (notes, see the N1 handoff): R10 a confirmation
-- on a draft pins its scope; R11 binding vs concurrent version edits; R12 lock
-- order for future writer RPCs; R13 dynamic coverage can widen a live offer (part
-- of the deferred group-retirement decision); R14 guard order depends on
-- trigger names. Whether group or items evidence must name an item (R6, first
-- half) is left to the claim packet: it depends on multi-item claim semantics.

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
-- Current demo state of a bound offer (R8). Promote-only by construction: any
-- demo source makes the row demo.
create function private.m1_offer_demo_state(p_offer_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(bool_or(x), false) from (
    select b.is_demo from public.offer_market_sides b where b.offer_id = p_offer_id
    union all
    select o.is_demo from public.offers o where o.id = p_offer_id
    union all
    select g.is_demo from public.offers o join public.organizations g on g.id = o.organization_id where o.id = p_offer_id
    union all
    select s.is_demo from public.offer_market_sides b
      join public.organization_market_sides s on s.organization_id = b.organization_id and s.market_side = b.market_side
    where b.offer_id = p_offer_id
  ) d(x)
$$;
revoke all on function private.m1_offer_demo_state(uuid) from public, anon, authenticated;

-- Clears the version's merchant-terms acknowledgement and locks its policy row
-- (R1, R2). Always writes the row (even when already clear) so that every caller
-- serializes on it.
create function private.m1_touch_benefit_policy(p_offer_version_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.offer_version_benefit_policies p
  set merchant_terms_acknowledged_at = null, merchant_terms_acknowledged_by = null
  where p.offer_version_id = p_offer_version_id;
end $$;
revoke all on function private.m1_touch_benefit_policy(uuid) from public, anon, authenticated;

create function private.m1_require_active_side(p_organization_id uuid, p_market_side text) returns boolean
language plpgsql set search_path = '' as $$
declare
  v_active boolean;
  v_demo boolean;
begin
  select l.side_active, l.side_demo into v_active, v_demo
  from private.k2_lock_market_side(p_organization_id, p_market_side) l;
  if not v_active then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;
  return v_demo;
end $$;
revoke all on function private.m1_require_active_side(uuid, text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- R4 (and R1 for version text): bound offer versions
-------------------------------------------------------------------------------
create or replace function private.m1_guard_bound_offer_version() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old_bound boolean := false;
  v_new_bound boolean := false;
begin
  if tg_op <> 'INSERT' then
    v_old_bound := exists (select 1 from public.offer_market_sides b where b.offer_id = old.offer_id);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bound := exists (select 1 from public.offer_market_sides b where b.offer_id = new.offer_id);
  end if;
  if not v_old_bound and not v_new_bound then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.published_at is not null then
      raise exception 'A bound offer gets new versions as drafts; publish them through the lifecycle' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.offer_id is distinct from old.offer_id then
    raise exception 'A version cannot move into or out of a bound offer' using errcode = '42501';
  end if;

  if old.status = 'draft' and old.published_at is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    -- Publication time is server-owned.
    if new.published_at is not null then
      new.published_at := now();
    end if;
    -- A change to the draft's own terms invalidates the merchant acknowledgement.
    if (to_jsonb(new) - array['status','published_at']) is distinct from (to_jsonb(old) - array['status','published_at']) then
      perform private.m1_touch_benefit_policy(old.id);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'A published version of a bound offer cannot be deleted' using errcode = '42501';
  end if;
  if old.published_at is null and new.published_at is not null then
    new.published_at := now();
  end if;
  if (to_jsonb(new) - array['status','published_at']) is distinct from (to_jsonb(old) - array['status','published_at'])
     or new.status = 'draft'
     or (old.published_at is not null and new.published_at is distinct from old.published_at) then
    raise exception 'Published terms of a bound offer version are immutable; create a new version' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger offer_versions_m1_bound_terms on public.offer_versions;
create trigger offer_versions_m1_bound_terms before insert or update or delete on public.offer_versions
  for each row execute function private.m1_guard_bound_offer_version();

-------------------------------------------------------------------------------
-- R5: locations and eligibility rules of a bound version freeze with it
-------------------------------------------------------------------------------
create function private.m1_guard_bound_version_terms_child() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_version uuid;
begin
  foreach v_version in array array[case when tg_op <> 'INSERT' then old.offer_version_id end,
                                   case when tg_op <> 'DELETE' then new.offer_version_id end] loop
    if v_version is not null and exists (
         select 1 from public.offer_versions v join public.offer_market_sides b on b.offer_id = v.offer_id
         where v.id = v_version) then
      if not private.m1_lock_offer_version_editable(v_version) then
        raise exception 'Terms of a published bound offer version are immutable' using errcode = '42501';
      end if;
      perform private.m1_touch_benefit_policy(v_version);
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function private.m1_guard_bound_version_terms_child() from public, anon, authenticated;

create trigger offer_locations_m1_bound_terms before insert or update or delete on public.offer_locations
  for each row execute function private.m1_guard_bound_version_terms_child();
create trigger offer_eligibility_rules_m1_bound_terms before insert or update or delete on public.offer_eligibility_rules
  for each row execute function private.m1_guard_bound_version_terms_child();

-------------------------------------------------------------------------------
-- R3, R7, R8, R1: scope and scope items
-------------------------------------------------------------------------------
create or replace function private.m1_guard_offer_version_scope() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_side_demo boolean;
  v_group_status text;
  v_group_revision integer;
begin
  if tg_op <> 'INSERT' then
    if not private.m1_lock_offer_version_editable(old.offer_version_id) then
      raise exception 'The scope of a published or non-draft offer version is immutable' using errcode = '42501';
    end if;
    perform private.m1_touch_benefit_policy(old.offer_version_id);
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
  else
    perform private.m1_touch_benefit_policy(new.offer_version_id);
  end if;

  v_side_demo := private.m1_require_active_side(new.organization_id, new.market_side);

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
    -- R3: the anchor is server-owned and moves only when the scope is pointed at
    -- a group (insert, a different group, or a different kind). Other updates
    -- keep it, so they never reconnect a restored group.
    if tg_op = 'INSERT' or new.item_group_id is distinct from old.item_group_id
       or new.scope_kind is distinct from old.scope_kind then
      new.item_group_revision := v_group_revision;
    else
      new.item_group_revision := old.item_group_revision;
    end if;
  else
    new.item_group_revision := null;
  end if;

  new.is_demo := private.m1_offer_demo_state(new.offer_id) or coalesce(v_side_demo, false)
                 or (tg_op = 'UPDATE' and old.is_demo);
  if tg_op = 'INSERT' then
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function private.m1_guard_offer_version_scope_item() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_item_status text;
  v_item_revision integer;
  v_offer_id uuid;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Scope items are added or removed, never edited' using errcode = '42501';
  end if;
  if not private.m1_lock_offer_version_editable(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end) then
    raise exception 'The scope of a published or non-draft offer version is immutable' using errcode = '42501';
  end if;
  perform private.m1_touch_benefit_policy(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end);
  if tg_op = 'DELETE' then
    return old;
  end if;
  perform private.m1_require_active_side(new.organization_id, new.market_side);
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
  select s.offer_id into v_offer_id from public.offer_version_scopes s where s.offer_version_id = new.offer_version_id;
  new.item_revision := v_item_revision;
  new.is_demo := v_offer_id is not null and private.m1_offer_demo_state(v_offer_id);
  new.created_at := now();
  return new;
end $$;

create or replace function private.m1_guard_scope_group_confirmation() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_group_status text;
  v_group_revision integer;
  v_offer_id uuid;
begin
  perform private.m1_require_active_side(new.organization_id, new.market_side);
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
  select s.offer_id into v_offer_id from public.offer_version_scopes s where s.offer_version_id = new.offer_version_id;
  new.is_demo := v_offer_id is not null and private.m1_offer_demo_state(v_offer_id);
  new.created_at := now();
  return new;
end $$;

-------------------------------------------------------------------------------
-- R1, R2, R7, R8, R9: benefit policies and benefits
-------------------------------------------------------------------------------
create or replace function private.m1_guard_offer_version_benefit_policy() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not private.m1_lock_offer_version_editable(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end) then
    raise exception 'Benefits of a published or non-draft offer version are immutable' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.offer_version_id is distinct from old.offer_version_id
       or new.offer_id is distinct from old.offer_id
       or new.organization_id is distinct from old.organization_id
       or new.market_side is distinct from old.market_side
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at) then
    raise exception 'Benefit policy version, offer, tenant and side are immutable' using errcode = '42501';
  end if;
  -- R7: creating a policy, changing its form or giving an acknowledgement needs
  -- an active side; clearing an acknowledgement (any draft edit) does not.
  if tg_op = 'INSERT' or new.reward_form is distinct from old.reward_form
     or (new.merchant_terms_acknowledged_at is not null and old.merchant_terms_acknowledged_at is null) then
    perform private.m1_require_active_side(new.organization_id, new.market_side);
  end if;
  new.is_demo := private.m1_offer_demo_state(new.offer_id) or (tg_op = 'UPDATE' and old.is_demo);
  -- The acknowledgement time is server-owned. Changing the reward form clears it;
  -- an existing acknowledgement is never moved forward (only cleared and given again).
  if tg_op = 'UPDATE' and new.reward_form is distinct from old.reward_form then
    new.merchant_terms_acknowledged_at := null;
    new.merchant_terms_acknowledged_by := null;
  elsif new.merchant_terms_acknowledged_at is not null then
    if tg_op = 'INSERT' or old.merchant_terms_acknowledged_at is null then
      new.merchant_terms_acknowledged_at := now();
    else
      new.merchant_terms_acknowledged_at := old.merchant_terms_acknowledged_at;
      new.merchant_terms_acknowledged_by := old.merchant_terms_acknowledged_by;
    end if;
  end if;
  if tg_op = 'INSERT' then
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function private.m1_guard_offer_version_benefit() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_offer_id uuid;
  v_item_status text;
  v_item_revision integer;
begin
  if not private.m1_lock_offer_version_editable(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end) then
    raise exception 'Benefits of a published or non-draft offer version are immutable' using errcode = '42501';
  end if;
  -- R1/R2: clear the acknowledgement and serialize on the policy row.
  perform private.m1_touch_benefit_policy(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end);
  if tg_op = 'DELETE' then
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.id is distinct from old.id
       or new.offer_version_id is distinct from old.offer_version_id
       or new.organization_id is distinct from old.organization_id
       or new.market_side is distinct from old.market_side
       or new.tier is distinct from old.tier
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at) then
    raise exception 'Benefit identity, version, tenant, side and tier are immutable' using errcode = '42501';
  end if;
  perform private.m1_require_active_side(new.organization_id, new.market_side);
  if new.free_item_id is not null then
    select i.status, i.revision into v_item_status, v_item_revision
    from public.catalog_items i
    where i.id = new.free_item_id and i.organization_id = new.organization_id and i.market_side = new.market_side
    for share;
    if not found then
      raise exception 'Catalog item not found for this organization and side' using errcode = '23503';
    end if;
    if v_item_status = 'retired' then
      raise exception 'A benefit cannot name a retired catalog item' using errcode = '23514';
    end if;
    -- R9: every write of a draft benefit records the item's current revision, so
    -- rewriting both tiers aligns them.
    new.free_item_revision := v_item_revision;
  else
    new.free_item_revision := null;
  end if;
  select p.offer_id into v_offer_id from public.offer_version_benefit_policies p where p.offer_version_id = new.offer_version_id;
  new.is_demo := (v_offer_id is not null and private.m1_offer_demo_state(v_offer_id)) or (tg_op = 'UPDATE' and old.is_demo);
  if tg_op = 'INSERT' then
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function private.m1_assert_benefit_tiers(p_offer_version_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_form text;
  v_std public.offer_version_benefits;
  v_cert public.offer_version_benefits;
begin
  select p.reward_form into v_form from public.offer_version_benefit_policies p
  where p.offer_version_id = p_offer_version_id;
  if v_form is null then
    return;
  end if;
  select b.* into v_std from public.offer_version_benefits b
  where b.offer_version_id = p_offer_version_id and b.tier = 'standard';
  select b.* into v_cert from public.offer_version_benefits b
  where b.offer_version_id = p_offer_version_id and b.tier = 'certified';

  if v_form = 'certified_only' then
    if v_std.id is not null then
      raise exception 'A certified-only benefit has no standard tier' using errcode = '23514';
    end if;
    if v_cert.id is not null and v_cert.benefit_kind not in ('free_item','buy_x_get_y') then
      raise exception 'Certified-only benefits are free-item or buy-one deals' using errcode = '23514';
    end if;
  elsif v_form = 'doubled' then
    if (v_std.id is not null and v_std.benefit_kind not in ('free_item','buy_x_get_y'))
       or (v_cert.id is not null and v_cert.benefit_kind not in ('free_item','buy_x_get_y')) then
      raise exception 'A doubled benefit is a free-item or buy-one deal' using errcode = '23514';
    end if;
    if v_std.id is not null and v_cert.id is not null then
      if v_std.benefit_kind <> v_cert.benefit_kind then
        raise exception 'Doubled tiers use the same kind of deal' using errcode = '23514';
      end if;
      if v_cert.reward_quantity::bigint <> 2 * v_std.reward_quantity::bigint then
        raise exception 'The certified free quantity is exactly twice the standard quantity' using errcode = '23514';
      end if;
      if v_cert.buy_quantity is distinct from v_std.buy_quantity then
        raise exception 'The required purchase quantity is the same for both tiers' using errcode = '23514';
      end if;
      if v_cert.get_discount_bps is distinct from v_std.get_discount_bps then
        raise exception 'The discount on the free items is the same for both tiers' using errcode = '23514';
      end if;
      if v_cert.free_item_id is distinct from v_std.free_item_id
         or v_cert.free_item_revision is distinct from v_std.free_item_revision
         or v_cert.free_item_label is distinct from v_std.free_item_label then
        raise exception 'Both tiers name the same free item (same revision)' using errcode = '23514';
      end if;
    end if;
  elsif v_form = 'greater_value' then
    if (v_std.id is not null and v_std.benefit_kind not in ('percent_off','amount_off'))
       or (v_cert.id is not null and v_cert.benefit_kind not in ('percent_off','amount_off')) then
      raise exception 'A greater-value benefit is a percentage or amount off' using errcode = '23514';
    end if;
    if v_std.id is not null and v_cert.id is not null then
      if v_std.benefit_kind <> v_cert.benefit_kind then
        raise exception 'Tiers are compared only within the same kind of deal' using errcode = '23514';
      end if;
      if v_cert.benefit_kind = 'percent_off' and v_cert.percent_bps <= v_std.percent_bps then
        raise exception 'The certified percentage is greater than the standard one' using errcode = '23514';
      end if;
      if v_cert.benefit_kind = 'amount_off' then
        if v_cert.currency_code <> v_std.currency_code then
          raise exception 'Tiers use the same currency' using errcode = '23514';
        end if;
        if v_cert.amount_minor <= v_std.amount_minor then
          raise exception 'The certified amount is greater than the standard one' using errcode = '23514';
        end if;
      end if;
    end if;
  end if;
end $$;

-------------------------------------------------------------------------------
-- R6, R8: claim evidence cites the claim-time state
-------------------------------------------------------------------------------
create or replace function private.m1_guard_claim_evidence_snapshot() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_claim_demo boolean;
  v_status text;
  v_revision integer;
begin
  if private.m1_lock_offer_version_editable(new.offer_version_id) then
    raise exception 'Claim evidence refers only to a published, frozen offer version' using errcode = '23514';
  end if;
  if new.item_group_id is not null then
    select g.status, g.revision into v_status, v_revision from public.catalog_item_groups g
    where g.id = new.item_group_id for share;
    if v_status is distinct from 'active' or new.item_group_revision is distinct from v_revision then
      raise exception 'Claim evidence refers to the current, active group revision' using errcode = '23514';
    end if;
    if private.m1_group_scope_state(new.offer_version_id) is distinct from 'connected' then
      raise exception 'Claim evidence needs a connected group scope (reconnection not confirmed)' using errcode = '23514';
    end if;
  end if;
  if new.evaluated_item_id is not null then
    select i.status, i.revision into v_status, v_revision from public.catalog_items i
    where i.id = new.evaluated_item_id for share;
    if v_status is distinct from 'active' or new.evaluated_item_revision is distinct from v_revision then
      raise exception 'Claim evidence refers to the current, active item revision' using errcode = '23514';
    end if;
  end if;
  select c.is_demo into v_claim_demo from public.offer_claims c where c.id = new.claim_id;
  new.is_demo := coalesce(v_claim_demo, false) or private.m1_offer_demo_state(new.offer_id);
  new.recorded_at := now();
  return new;
end $$;

-------------------------------------------------------------------------------
-- R1: the issue rule treats a missing acknowledgement as the only freshness test
-------------------------------------------------------------------------------
create or replace function private.m1_offer_version_structure_issues(p_offer_version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[] := '{}';
  v_offer_id uuid;
  v_binding public.offer_market_sides;
  v_scope public.offer_version_scopes;
  v_policy public.offer_version_benefit_policies;
  v_group_state text;
begin
  select v.offer_id into v_offer_id from public.offer_versions v where v.id = p_offer_version_id;
  if v_offer_id is null then
    return array['offer_version_not_found'];
  end if;
  select b.* into v_binding from public.offer_market_sides b where b.offer_id = v_offer_id;
  if v_binding.offer_id is null then
    return array['market_side_binding_missing'];
  end if;
  if not private.organization_market_side_is_active(v_binding.organization_id, v_binding.market_side) then
    v_issues := array_append(v_issues, 'market_side_not_active');
  end if;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = p_offer_version_id;
  if v_scope.offer_version_id is null then
    v_issues := array_append(v_issues, 'scope_missing');
  elsif v_scope.scope_kind = 'items' then
    if not exists (select 1 from public.offer_version_scope_items si where si.offer_version_id = p_offer_version_id) then
      v_issues := array_append(v_issues, 'scope_items_empty');
    elsif exists (select 1 from public.offer_version_scope_items si
                  join public.catalog_items i on i.id = si.item_id
                  where si.offer_version_id = p_offer_version_id and i.status <> 'active') then
      v_issues := array_append(v_issues, 'scope_item_not_active');
    end if;
  elsif v_scope.scope_kind = 'group' then
    v_group_state := private.m1_group_scope_state(p_offer_version_id);
    if v_group_state = 'group_retired' then
      v_issues := array_append(v_issues, 'scope_group_retired');
    elsif v_group_state = 'reconnection_required' then
      v_issues := array_append(v_issues, 'scope_group_reconnection_required');
    end if;
    if not exists (select 1 from public.catalog_items i
                   where i.item_group_id = v_scope.item_group_id and i.status = 'active') then
      v_issues := array_append(v_issues, 'scope_group_has_no_active_items');
    end if;
  end if;

  select p.* into v_policy from public.offer_version_benefit_policies p where p.offer_version_id = p_offer_version_id;
  if v_policy.offer_version_id is null then
    v_issues := array_append(v_issues, 'benefit_policy_missing');
  else
    if not exists (select 1 from public.offer_version_benefits b
                   where b.offer_version_id = p_offer_version_id and b.tier = 'certified') then
      v_issues := array_append(v_issues, 'certified_benefit_missing');
    end if;
    if v_policy.reward_form in ('doubled','greater_value')
       and not exists (select 1 from public.offer_version_benefits b
                       where b.offer_version_id = p_offer_version_id and b.tier = 'standard') then
      v_issues := array_append(v_issues, 'standard_benefit_missing');
    end if;
    if exists (select 1 from public.offer_version_benefits b join public.catalog_items i on i.id = b.free_item_id
               where b.offer_version_id = p_offer_version_id and i.status <> 'active') then
      v_issues := array_append(v_issues, 'free_item_not_active');
    end if;
    -- Any change to benefits, scope or the draft's terms clears the
    -- acknowledgement in the same transaction (R1), so absence is the test.
    if v_policy.merchant_terms_acknowledged_at is null then
      v_issues := array_append(v_issues, 'merchant_terms_not_acknowledged');
    end if;
  end if;
  return v_issues;
end $$;

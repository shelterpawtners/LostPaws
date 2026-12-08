-- M1 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- O05 / O12 (B1 LC-6): structured standard and certified benefit records.
--
-- * Money is a positive integer minor-unit amount with an explicit ISO-style
--   currency code; percentages are integer basis points; quantities are explicit
--   positive integers. Nothing is calculated, rounded or derived as savings.
-- * Founder direction 4 (#253 comment 7403370843), resolving B1-OD-03:
--     'doubled'        the certified free (or "get") quantity is exactly twice
--                      the standard one; the required purchase quantity, the
--                      discount on the free items and the free item itself are
--                      unchanged;
--     'certified_only' the earlier certified-only option, for free-item and
--                      buy-one deals only (numeric certified-only deals stay
--                      rejected until B1-OD-04 is decided).
--   'greater_value' (owner decision 3 on #311, B1 LC-6) keeps numeric deals
--   comparable only within the same kind and currency.
-- * Benefits remain subject to explicit merchant terms: the version's terms and
--   an explicit acknowledgement record. The wording is not decided here.
-- * Not invented here: per-claim or per-person limits, quantity ceilings,
--   eligibility conditions, the cutover date (B1-OD-09), 'special_price'
--   (B1-OD-11), generated display text or any savings figure.
-- * Existing offers and claims are unchanged; no writer exists in this packet.

-------------------------------------------------------------------------------
-- 1. Tables
-------------------------------------------------------------------------------
create table public.offer_version_benefit_policies (
  offer_version_id uuid primary key,
  offer_id uuid not null,
  organization_id uuid not null,
  market_side text not null,
  reward_form text not null check (reward_form in ('greater_value','certified_only','doubled')),
  merchant_terms_acknowledged_at timestamptz,
  merchant_terms_acknowledged_by uuid references public.profiles(id),
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (offer_version_id, offer_id)
    references public.offer_versions(id, offer_id) on update restrict on delete restrict,
  foreign key (offer_id, organization_id, market_side)
    references public.offer_market_sides(offer_id, organization_id, market_side) on update restrict on delete restrict,
  unique (offer_version_id, organization_id, market_side),
  constraint offer_version_benefit_policies_ack_shape
    check ((merchant_terms_acknowledged_at is null) = (merchant_terms_acknowledged_by is null))
);
create index offer_version_benefit_policies_offer_idx on public.offer_version_benefit_policies(offer_id);

create table public.offer_version_benefits (
  id uuid primary key default gen_random_uuid(),
  offer_version_id uuid not null,
  organization_id uuid not null,
  market_side text not null,
  tier text not null check (tier in ('standard','certified')),
  benefit_kind text not null check (benefit_kind in ('percent_off','amount_off','free_item','buy_x_get_y')),
  percent_bps integer check (percent_bps between 1 and 10000),
  amount_minor bigint check (amount_minor > 0),
  currency_code char(3) check (currency_code ~ '^[A-Z]{3}$'),
  buy_quantity integer check (buy_quantity > 0),
  reward_quantity integer check (reward_quantity > 0),
  get_discount_bps integer check (get_discount_bps between 1 and 10000),
  free_item_id uuid,
  free_item_revision integer,
  free_item_label text check (free_item_label is null
    or (char_length(btrim(free_item_label)) between 1 and 120 and free_item_label = btrim(free_item_label))),
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (offer_version_id, tier),
  unique (id, offer_version_id, tier),
  -- A benefit needs its version's policy, on the same tenant and side.
  foreign key (offer_version_id, organization_id, market_side)
    references public.offer_version_benefit_policies(offer_version_id, organization_id, market_side)
    on update restrict on delete restrict,
  -- A free item from the catalog is on the same tenant and side (X1-07).
  foreign key (free_item_id, organization_id, market_side)
    references public.catalog_items(id, organization_id, market_side) on update restrict on delete restrict,
  foreign key (free_item_id, free_item_revision)
    references public.catalog_item_revisions(item_id, revision) on update restrict on delete restrict,
  constraint offer_version_benefits_free_item_revision_shape
    check ((free_item_id is null) = (free_item_revision is null)),
  -- Each kind carries exactly its own fields.
  constraint offer_version_benefits_kind_shape check (
    (benefit_kind = 'percent_off'
      and percent_bps is not null
      and amount_minor is null and currency_code is null
      and buy_quantity is null and reward_quantity is null and get_discount_bps is null
      and free_item_id is null and free_item_label is null)
    or (benefit_kind = 'amount_off'
      and amount_minor is not null and currency_code is not null
      and percent_bps is null
      and buy_quantity is null and reward_quantity is null and get_discount_bps is null
      and free_item_id is null and free_item_label is null)
    or (benefit_kind = 'free_item'
      and reward_quantity is not null
      and (free_item_id is not null or free_item_label is not null)
      and percent_bps is null and amount_minor is null and currency_code is null
      and buy_quantity is null and get_discount_bps is null)
    or (benefit_kind = 'buy_x_get_y'
      and buy_quantity is not null and reward_quantity is not null and get_discount_bps is not null
      and percent_bps is null and amount_minor is null and currency_code is null)
  )
);
create index offer_version_benefits_free_item_idx on public.offer_version_benefits(free_item_id) where free_item_id is not null;

-------------------------------------------------------------------------------
-- 2. Row guards: draft-only writes, server-owned columns
-------------------------------------------------------------------------------
create function private.m1_guard_offer_version_benefit_policy() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_binding_demo boolean;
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
  select b.is_demo into v_binding_demo from public.offer_market_sides b where b.offer_id = new.offer_id;
  new.is_demo := coalesce(v_binding_demo, false);
  -- The acknowledgement time is server-owned. Changing the reward form clears it,
  -- so terms are acknowledged again for the new form.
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
revoke all on function private.m1_guard_offer_version_benefit_policy() from public, anon, authenticated;

create function private.m1_guard_offer_version_benefit() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_policy_demo boolean;
  v_item_status text;
  v_item_revision integer;
begin
  if not private.m1_lock_offer_version_editable(case when tg_op = 'DELETE' then old.offer_version_id else new.offer_version_id end) then
    raise exception 'Benefits of a published or non-draft offer version are immutable' using errcode = '42501';
  end if;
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
  if new.free_item_id is not null then
    select i.status, i.revision into v_item_status, v_item_revision
    from public.catalog_items i
    where i.id = new.free_item_id and i.organization_id = new.organization_id and i.market_side = new.market_side
    for share;
    if not found then
      raise exception 'Catalog item not found for this organization and side' using errcode = '23503';
    end if;
    if tg_op = 'INSERT' or new.free_item_id is distinct from old.free_item_id then
      if v_item_status = 'retired' then
        raise exception 'A benefit cannot name a retired catalog item' using errcode = '23514';
      end if;
      new.free_item_revision := v_item_revision;
    else
      new.free_item_revision := old.free_item_revision;
    end if;
  else
    new.free_item_revision := null;
  end if;
  select p.is_demo into v_policy_demo from public.offer_version_benefit_policies p
  where p.offer_version_id = new.offer_version_id;
  new.is_demo := coalesce(v_policy_demo, false);
  if tg_op = 'INSERT' then
    new.updated_by := new.created_by;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function private.m1_guard_offer_version_benefit() from public, anon, authenticated;

create trigger offer_version_benefit_policies_guard before insert or update or delete on public.offer_version_benefit_policies
  for each row execute function private.m1_guard_offer_version_benefit_policy();
create trigger offer_version_benefit_policies_no_truncate before truncate on public.offer_version_benefit_policies
  for each statement execute function private.block_all_mutation();
create trigger offer_version_benefits_guard before insert or update or delete on public.offer_version_benefits
  for each row execute function private.m1_guard_offer_version_benefit();
create trigger offer_version_benefits_no_truncate before truncate on public.offer_version_benefits
  for each statement execute function private.block_all_mutation();

-------------------------------------------------------------------------------
-- 3. Tier consistency, checked at commit so both tiers can be edited together.
--    Present rows must always be consistent; completeness (for example "a
--    certified row exists") is a publish-time issue, see section 4.
-------------------------------------------------------------------------------
create function private.m1_assert_benefit_tiers(p_offer_version_id uuid) returns void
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
         or v_cert.free_item_label is distinct from v_std.free_item_label then
        raise exception 'Both tiers name the same free item' using errcode = '23514';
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
revoke all on function private.m1_assert_benefit_tiers(uuid) from public, anon, authenticated;

create function private.m1_check_benefit_tiers() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE','DELETE') then
    perform private.m1_assert_benefit_tiers(old.offer_version_id);
  end if;
  if tg_op in ('INSERT','UPDATE') then
    perform private.m1_assert_benefit_tiers(new.offer_version_id);
  end if;
  return null;
end $$;
revoke all on function private.m1_check_benefit_tiers() from public, anon, authenticated;

create constraint trigger offer_version_benefits_tiers
  after insert or update or delete on public.offer_version_benefits
  deferrable initially deferred
  for each row execute function private.m1_check_benefit_tiers();
create constraint trigger offer_version_benefit_policies_tiers
  after insert or update on public.offer_version_benefit_policies
  deferrable initially deferred
  for each row execute function private.m1_check_benefit_tiers();

-------------------------------------------------------------------------------
-- 4. Publish-time issues (private reference rule; not granted, not called by
--    any live path). Returns stable issue codes; an empty array means the
--    structured version is complete. Fail closed: nothing widens to 'all'.
-------------------------------------------------------------------------------
create function private.m1_offer_version_structure_issues(p_offer_version_id uuid) returns text[]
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
    -- An acknowledgement older than the latest benefit change is stale.
    if v_policy.merchant_terms_acknowledged_at is null
       or exists (select 1 from public.offer_version_benefits b
                  where b.offer_version_id = p_offer_version_id
                    and b.updated_at > v_policy.merchant_terms_acknowledged_at) then
      v_issues := array_append(v_issues, 'merchant_terms_not_acknowledged');
    end if;
  end if;
  return v_issues;
end $$;
revoke all on function private.m1_offer_version_structure_issues(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 5. RLS and explicit grants
-------------------------------------------------------------------------------
alter table public.offer_version_benefit_policies enable row level security;
alter table public.offer_version_benefits enable row level security;

create policy offer_version_benefit_policies_member_read on public.offer_version_benefit_policies
  for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
create policy offer_version_benefits_member_read on public.offer_version_benefits
  for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

revoke all on table public.offer_version_benefit_policies from public, anon, authenticated, service_role;
revoke all on table public.offer_version_benefits from public, anon, authenticated, service_role;
grant select on table public.offer_version_benefit_policies to authenticated;
grant select on table public.offer_version_benefit_policies to service_role;
grant select on table public.offer_version_benefits to authenticated;
grant select on table public.offer_version_benefits to service_role;

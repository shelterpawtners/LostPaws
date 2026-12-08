-- R3 claim packet (#253, #311): standard-tier claims of structured offers.
-- Founder-approved 2026-12-05 (#325): build on a held branch; not merged to
-- `integration` until R2 ships; production only in R3 with approval.
--
-- * One claim operation for structured offers. Certified (adopted-pet) claims
--   stay off until the certification design (IF-05): the applied tier is
--   always 'standard', and certified-only offers are refused.
-- * Every claim writes the M1 claim-time evidence record (offer version,
--   benefit row, scope, current group and item revisions); the M1/N1 guard on
--   that table stays the enforcement layer.
-- * Redemption uses the existing validate_redemption_code / confirm_redemption.
-- * Lock order: offer row, version row, then the claim and evidence rows.

-- Which item a claim names (#355 CLAUDE-13): optional; an 'items' scope with
-- exactly one item names it automatically; any named item must be covered.
create function private.r3_claim_item(p_offer_version_id uuid, p_item_id uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_scope public.offer_version_scopes;
  v_only uuid;
begin
  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = p_offer_version_id;
  if p_item_id is null then
    if v_scope.scope_kind = 'items' then
      select min(si.item_id::text)::uuid into v_only from public.offer_version_scope_items si
      where si.offer_version_id = p_offer_version_id
      having count(*) = 1;
      return v_only;
    end if;
    return null;
  end if;
  if not exists (select 1 from public.catalog_items i
                 where i.id = p_item_id and i.organization_id = v_scope.organization_id and i.market_side = v_scope.market_side) then
    raise exception 'Catalog item not found for this business and side' using errcode = '23503';
  end if;
  if not private.m1_scope_covers_item(p_offer_version_id, p_item_id) then
    raise exception 'This offer does not cover that item' using errcode = '23514';
  end if;
  return p_item_id;
end $$;
revoke all on function private.r3_claim_item(uuid, uuid) from public, anon, authenticated;

create function public.claim_structured_offer(
  p_offer_id uuid,
  p_pet_id uuid default null,
  p_item_id uuid default null
) returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_binding public.offer_market_sides;
  v_scope public.offer_version_scopes;
  v_form text;
  v_benefit public.offer_version_benefits;
  v_item uuid;
  v_item_revision integer;
  v_group_revision integer;
  v_claim uuid := gen_random_uuid();
  v_token uuid := gen_random_uuid();
  v_raw text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_expires timestamptz;
  v_used integer;
  v_demo boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  select b.* into v_binding from public.offer_market_sides b where b.offer_id = p_offer_id;
  if v_offer.id is null or v_binding.offer_id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if v_offer.status <> 'active'
     or v_version.status not in ('published', 'scheduled') or v_version.published_at is null
     or (v_version.starts_at is not null and v_version.starts_at > now())
     or (v_version.ends_at is not null and v_version.ends_at <= now())
     or not exists (select 1 from public.organizations g where g.id = v_offer.organization_id and g.status = 'active')
     or not private.organization_market_side_is_active(v_binding.organization_id, v_binding.market_side) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  select p.reward_form into v_form from public.offer_version_benefit_policies p where p.offer_version_id = v_version.id;
  if v_form = 'certified_only' then
    raise exception 'Certified claims open later' using errcode = '23514';
  end if;
  -- IF-05 is not built: every claim applies the standard tier.
  select b.* into v_benefit from public.offer_version_benefits b
  where b.offer_version_id = v_version.id and b.tier = 'standard';
  if v_benefit.id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  if p_pet_id is not null and not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Pet is not under your guardianship' using errcode = '42501';
  end if;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_version.id;
  v_item := private.r3_claim_item(v_version.id, p_item_id);
  if v_scope.scope_kind = 'group' and private.m1_group_scope_state(v_version.id) <> 'connected' then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  -- Limits (same semantics as the legacy claim).
  select count(*) into v_used from public.offer_claims c
  where c.offer_version_id = v_version.id and c.status in ('claimed', 'reserved', 'utilized');
  if v_version.availability_limit is not null and v_used >= v_version.availability_limit then
    raise exception 'Offer inventory is no longer available' using errcode = '23514';
  end if;
  if v_version.per_user_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.guardian_id = v_uid and c.status <> 'cancelled') >= v_version.per_user_limit then
    raise exception 'Per-user claim limit reached' using errcode = '23514';
  end if;
  if p_pet_id is not null and v_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.pet_id = p_pet_id and c.status <> 'cancelled') >= v_version.per_pet_limit then
    raise exception 'Per-pet claim limit reached' using errcode = '23514';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  v_demo := private.m1_offer_demo_state(v_offer.id);
  insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
  values (v_token, 'guardian_redemption', encode(extensions.digest(v_raw, 'sha256'), 'hex'), 'offer_claim', v_claim, v_expires, v_uid);
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_uid, p_pet_id, 'claimed', v_expires, v_token, v_demo);

  if v_scope.item_group_id is not null then
    select g.revision into v_group_revision from public.catalog_item_groups g where g.id = v_scope.item_group_id;
  end if;
  if v_item is not null then
    select i.revision into v_item_revision from public.catalog_items i where i.id = v_item;
  end if;
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values (v_claim, v_offer.id, v_version.id, v_binding.organization_id, v_binding.market_side,
    'standard', v_benefit.id, v_scope.scope_kind, v_scope.item_group_id, v_group_revision, v_item, v_item_revision);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.claim', 'offer_claim', v_claim, 'success',
          jsonb_build_object('offer_id', v_offer.id, 'version_id', v_version.id, 'tier', 'standard'));
  return query select v_claim, v_raw, v_expires, 'standard'::text, private.db1a_benefit_json(v_version.id, 'standard');
end $$;
revoke all on function public.claim_structured_offer(uuid, uuid, uuid) from public, anon;
grant execute on function public.claim_structured_offer(uuid, uuid, uuid) to authenticated;

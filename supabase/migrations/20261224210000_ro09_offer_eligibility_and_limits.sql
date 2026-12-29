-- RO-09 (#582): who can claim an offer, and how its limits count.
-- Founder decisions of 2026-12-24 on #582.
--
--   * Pet offers need one active, living, linked pet, also for the standard
--     benefit. There is no claim without a pet. The certified benefit still
--     needs that pet's own verified adoption (IF-05).
--   * Human offers belong to the Guardian account. The claim keeps no pet. The
--     certified benefit applies when one of the account's linked pets qualifies
--     by itself; the evidence row records which adoption record proved it.
--   * Limits count every claim on the offer, whichever published version it was
--     made under, so a revision never refills an allowance.
--   * On a Human offer a per-pet limit published before this change counts per
--     account. More linked pets never add claims.
--   * The phase 1 key (one claim per version, Guardian and pet) is dropped. It
--     refused a published limit such as 2 per pet with a raw error, and a new
--     version reset it. The published limits now decide alone.
--   * public_structured_offers adds remaining_quantity (null = no total limit).
--
-- Nothing is rewritten: existing claims, codes, evidence and published terms
-- stay as they are, and redemption does not re-check eligibility (IF-05 E6).
-- Compatible with the app before this change: signatures are the same, and the
-- one new result column is last.

alter table public.offer_claims drop constraint offer_claims_offer_version_id_guardian_id_pet_id_key;
create index offer_claims_offer_version_idx on public.offer_claims(offer_version_id);
create index offer_claims_offer_status_idx on public.offer_claims(offer_id, status);

-------------------------------------------------------------------------------
-- 1. Linked pets and limits
-------------------------------------------------------------------------------
create function private.ro09_linked_pets(p_guardian_id uuid) returns setof uuid
language sql stable set search_path = '' as $$
  select g.pet_id from public.guardianships g
  where g.guardian_id = p_guardian_id and g.status = 'active' and g.ended_at is null
    and g.relationship in ('primary', 'co_guardian')
$$;
revoke all on function private.ro09_linked_pets(uuid) from public, anon, authenticated;

-- What is left of a limited offer, or null when it has no total limit.
create function private.ro09_remaining(p_offer_id uuid, p_availability_limit integer) returns integer
language sql stable set search_path = '' as $$
  select case when p_availability_limit is not null then greatest(0, p_availability_limit - (
    select count(*) from public.offer_claims c
    where c.offer_id = p_offer_id and c.status in ('claimed', 'reserved', 'utilized')))::integer end
$$;
revoke all on function private.ro09_remaining(uuid, integer) from public, anon, authenticated;

-- The limit that refuses a new claim: availability | per_guardian | per_pet | null.
-- Shared by claim and preview. A per-pet limit counts the pet's claims across
-- all its Guardians (E8).
create function private.ro09_limit_reached(p_offer public.offers, p_version public.offer_versions,
                                           p_guardian_id uuid, p_pet_id uuid) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_account_limit integer := case when p_offer.market_side = 'people'
    then least(p_version.per_user_limit, p_version.per_pet_limit) else p_version.per_user_limit end;
begin
  if private.ro09_remaining(p_offer.id, p_version.availability_limit) = 0 then
    return 'availability';
  end if;
  if v_account_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_id = p_offer.id and c.guardian_id = p_guardian_id and c.status <> 'cancelled') >= v_account_limit then
    return 'per_guardian';
  end if;
  if p_offer.market_side = 'pets' and p_pet_id is not null and p_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_id = p_offer.id and c.pet_id = p_pet_id and c.status <> 'cancelled') >= p_version.per_pet_limit then
    return 'per_pet';
  end if;
  return null;
end $$;
revoke all on function private.ro09_limit_reached(public.offers, public.offer_versions, uuid, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. The tier decision
-------------------------------------------------------------------------------
-- As IF-05, except: a Pets offer always needs an active, living pet, and a
-- People offer looks at the account's pets and ignores p_pet_id.
create or replace function private.if05_choose_tier(p_offer public.offers, p_version_id uuid, p_pet_id uuid, p_guardian_id uuid)
returns table(tier text, reason text, basis text, adoption_record_id uuid, transition_id uuid,
              certified_hold_until timestamptz, transition_through date)
language plpgsql stable set search_path = '' as $$
declare
  v_has_standard boolean;
  v_has_certified boolean;
  v_demo boolean := private.m1_offer_demo_state(p_offer.id);
  v_pet public.pets;
  v_cert record;
  v_refusal text;
begin
  select bool_or(b.tier = 'standard'), bool_or(b.tier = 'certified') into v_has_standard, v_has_certified
  from public.offer_version_benefits b where b.offer_version_id = p_version_id;
  v_has_standard := coalesce(v_has_standard, false);
  v_has_certified := coalesce(v_has_certified, false);

  if p_offer.market_side = 'pets' then
    select p.* into v_pet from public.pets p where p.id = p_pet_id;
    v_refusal := case
      when p_pet_id is null then 'pet_required'
      when v_pet.id is null or not private.is_active_guardian(p_pet_id, p_guardian_id, array['primary', 'co_guardian'])
        then 'not_guardian'
      when v_pet.record_status <> 'active' then 'pet_inactive'
      when v_pet.life_status = 'deceased' then 'pets_side_after_death'
    end;
    if v_refusal is not null then
      return query select null::text, v_refusal, 'none'::text, null::uuid, null::uuid, null::timestamptz, null::date;
      return;
    end if;
  end if;

  if not v_has_certified then
    return query select case when v_has_standard then 'standard' end, 'standard'::text, 'standard'::text,
      null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;

  if p_offer.market_side = 'pets' then
    select c.* into v_cert from private.if05_certification(p_pet_id, p_guardian_id, 'pets', v_demo) c;
  else
    -- Each pet is judged by itself. The best result stands for the account;
    -- without one, the reason closest to qualifying is explained.
    select c.* into v_cert
    from private.ro09_linked_pets(p_guardian_id) l(pet_id)
    cross join lateral private.if05_certification(l.pet_id, p_guardian_id, p_offer.market_side, v_demo) c
    order by array_position(array['certified', 'compassionate_transition', 'transfer_pause', 'verification_pending',
                                  'verification_revoked', 'not_verified'], c.reason) nulls last,
             c.certified_hold_until nulls last, l.pet_id
    limit 1;
    if not found then
      return query select case when v_has_standard then 'standard' end, 'no_linked_pet'::text,
        case when v_has_standard then 'standard' else 'none' end, null::uuid, null::uuid, null::timestamptz, null::date;
      return;
    end if;
  end if;

  if v_cert.basis <> 'none' then
    return query select 'certified'::text, v_cert.reason, v_cert.basis, v_cert.adoption_record_id, v_cert.transition_id,
      v_cert.certified_hold_until, v_cert.transition_through;
  else
    return query select case when v_has_standard then 'standard' end, v_cert.reason,
      case when v_has_standard then 'standard' else 'none' end, null::uuid, null::uuid,
      v_cert.certified_hold_until, v_cert.transition_through;
  end if;
end $$;
revoke all on function private.if05_choose_tier(public.offers, uuid, uuid, uuid) from public, anon, authenticated;

-- Certified evidence without a claim pet is only valid on a Human offer, and
-- only when the adoption record's pet is linked to the claim's Guardian.
create or replace function private.if05_guard_claim_evidence_basis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_claim public.offer_claims;
  v_proof_pet uuid;
begin
  if new.eligibility_basis = 'standard' then
    return new;
  end if;
  select c.* into v_claim from public.offer_claims c where c.id = new.claim_id;
  select r.pet_id into v_proof_pet from public.pet_adoption_records r
  where r.id = new.adoption_record_id and r.record_status = 'verified' and r.is_demo = v_claim.is_demo;
  if v_proof_pet is null
     or (v_claim.pet_id is not null and v_claim.pet_id <> v_proof_pet)
     or (v_claim.pet_id is null
         and (new.market_side <> 'people'
              or v_proof_pet not in (select private.ro09_linked_pets(v_claim.guardian_id)))) then
    raise exception 'Certified claim evidence needs the pet''s verified adoption record' using errcode = '23514';
  end if;
  if new.eligibility_basis = 'compassionate_transition'
     and (new.market_side <> 'people'
          or not exists (select 1 from public.pet_compassionate_transitions t
                         where t.id = new.transition_id and t.pet_id = v_proof_pet
                           and t.guardian_id = v_claim.guardian_id and t.status = 'recorded'
                           and t.starts_on <= current_date and current_date < t.ends_on)) then
    raise exception 'Transition claim evidence needs the Guardian''s current transition on a People offer' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.if05_guard_claim_evidence_basis() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Claim and preview
-------------------------------------------------------------------------------
-- D5's command with the pet, tier and limit rules above.
create or replace function public.claim_structured_offer(
  p_offer_id uuid,
  p_pet_id uuid default null,
  p_item_id uuid default null,
  p_expected_offer_version_id uuid default null,
  p_expected_tier text default null
) returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
                offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
                pet_id uuid, pet_name text, pet_photo_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_scope public.offer_version_scopes;
  v_choice record;
  v_benefit public.offer_version_benefits;
  v_item uuid;
  v_item_revision integer;
  v_group_revision integer;
  v_claim uuid := gen_random_uuid();
  v_token uuid := gen_random_uuid();
  v_raw text;
  v_attempt integer := 0;
  v_expires timestamptz;
  v_limit text;
  v_claim_pet uuid;
  v_demo boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expected_tier is not null and p_expected_tier not in ('standard', 'certified') then
    raise exception 'Expected tier must be standard or certified' using errcode = '22023';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if not private.if05_offer_open(v_offer, v_version) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  if p_expected_offer_version_id is not null and p_expected_offer_version_id <> v_version.id then
    raise exception 'This offer changed. Review it before claiming.' using errcode = '23514', hint = 'preview_changed';
  end if;

  if p_pet_id is not null then
    if not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
      raise exception 'Pet is not under your guardianship' using errcode = '42501';
    end if;
  end if;
  -- Lock order: offer, version, pets. Revocation and guardianship changes wait.
  -- A Human offer belongs to the account, so its claim keeps no pet and every
  -- linked pet that could prove the certified tier is locked.
  if v_offer.market_side = 'people' then
    perform 1 from public.pets p
    where p.id in (select private.ro09_linked_pets(v_uid)) order by p.id for share;
  else
    v_claim_pet := p_pet_id;
    perform 1 from public.pets p where p.id = p_pet_id for share;
  end if;

  select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, v_claim_pet, v_uid) c;
  if v_choice.tier is null then
    if v_choice.reason = 'pet_required' then
      raise exception 'Choose a pet to claim this offer' using errcode = '23514', hint = 'pet_required';
    end if;
    if v_choice.reason in ('pet_inactive', 'pets_side_after_death') then
      raise exception 'This pet cannot be used for this offer' using errcode = '23514', hint = 'pet_ineligible',
        detail = v_choice.reason;
    end if;
    raise exception 'This offer is for adopted shelter pets' using errcode = '23514', hint = 'certified_only',
      detail = v_choice.reason;
  end if;
  if p_expected_tier is not null and p_expected_tier <> v_choice.tier then
    raise exception 'Your benefit for this offer changed. Review it before claiming.' using errcode = '23514',
      hint = 'preview_changed', detail = v_choice.reason;
  end if;
  select b.* into v_benefit from public.offer_version_benefits b
  where b.offer_version_id = v_version.id and b.tier = v_choice.tier;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_version.id;
  v_item := private.r3_claim_item(v_version.id, p_item_id);

  -- Limits, under the offer row lock so simultaneous claims are counted in turn.
  v_limit := private.ro09_limit_reached(v_offer, v_version, v_uid, v_claim_pet);
  if v_limit = 'availability' then
    raise exception 'Offer inventory is no longer available' using errcode = '23514', hint = 'availability';
  elsif v_limit = 'per_guardian' then
    raise exception 'Per-user claim limit reached' using errcode = '23514', hint = 'per_guardian';
  elsif v_limit = 'per_pet' then
    raise exception 'Per-pet claim limit reached' using errcode = '23514', hint = 'per_pet';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  v_demo := private.m1_offer_demo_state(v_offer.id);
  -- D5: a fresh short code; a digest collision with any earlier token draws again.
  loop
    v_raw := private.d5_new_redeem_code();
    v_attempt := v_attempt + 1;
    begin
      insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
      values (v_token, 'guardian_redemption', private.d5_redeem_digest(v_raw), 'offer_claim', v_claim, v_expires, v_uid);
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_uid, v_claim_pet, 'claimed', v_expires, v_token, v_demo);

  if v_scope.item_group_id is not null then
    select g.revision into v_group_revision from public.catalog_item_groups g where g.id = v_scope.item_group_id;
  end if;
  if v_item is not null then
    select i.revision into v_item_revision from public.catalog_items i where i.id = v_item;
  end if;
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision,
    eligibility_basis, adoption_record_id, transition_id)
  values (v_claim, v_offer.id, v_version.id, v_offer.organization_id, v_offer.market_side,
    v_choice.tier, v_benefit.id, v_scope.scope_kind, v_scope.item_group_id, v_group_revision, v_item, v_item_revision,
    v_choice.basis, v_choice.adoption_record_id, v_choice.transition_id);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.claim', 'offer_claim', v_claim, 'success',
          jsonb_build_object('offer_id', v_offer.id, 'version_id', v_version.id, 'tier', v_choice.tier,
                             'basis', v_choice.basis));
  return query
  select v_claim, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4), v_expires, v_choice.tier,
         private.db1a_benefit_json(v_version.id, v_choice.tier),
         v_version.id, v_version.ends_at, v_version.open_ended,
         v_claim_pet, pp.pet_name, pp.pet_photo_path
  from (select 1) one
  left join private.d5_claim_pet(v_claim_pet, v_uid) pp on true;
end $$;
revoke all on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) to authenticated;

-- A People offer gives one row, for the account (pet_id null). A Pets offer
-- gives one row per linked pet, plus a pet_id null row that is never claimable.
create or replace function public.preview_offer_claim(p_offer_id uuid)
returns table(pet_id uuid, offer_version_id uuid, tier text, benefit jsonb, claimable boolean, reason text,
              limit_reached text, certified_hold_until timestamptz, transition_through date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_pet uuid;
  v_choice record;
  v_limit text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id;
  if not coalesce(private.if05_offer_open(v_offer, v_version), false) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  for v_pet in
    select null::uuid
    union all
    (select p.id from public.pets p
     where v_offer.market_side = 'pets' and p.id in (select private.ro09_linked_pets(v_uid))
     order by p.name, p.id)
  loop
    select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, v_pet, v_uid) c;
    v_limit := private.ro09_limit_reached(v_offer, v_version, v_uid, v_pet);
    return query select v_pet, v_version.id, v_choice.tier,
      case when v_choice.tier is not null then private.db1a_benefit_json(v_version.id, v_choice.tier) end,
      v_choice.tier is not null and v_limit is null, v_choice.reason, v_limit,
      v_choice.certified_hold_until, v_choice.transition_through;
  end loop;
end $$;
revoke all on function public.preview_offer_claim(uuid) from public, anon;
grant execute on function public.preview_offer_claim(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 4. Public read: the remaining quantity
-------------------------------------------------------------------------------
drop function public.public_structured_offers(uuid, text, uuid, uuid);
create function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null,
  p_community_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean, business_logo_path text,
  remaining_quantity integer)
language sql stable security definer set search_path = '' as $$
  select p.*, private.public_business_logo_path(g.id, g.logo_path),
         private.ro09_remaining(o.id, v.availability_limit)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
    and (p_community_id is null or private.is_active_community_participant(o.organization_id, p_community_id))
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid, uuid) to anon, authenticated;

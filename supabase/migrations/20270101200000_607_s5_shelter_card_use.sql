-- #607 packet S5: shelter staff use the ShelterCARD of a pet in their care.
-- Owner rule 2 of 2026-12-30 (#607 comment 8234917302): while the pet is with
-- the shelter, its staff can use its ShelterCARD and reward offers, and each
-- redemption's pledge goes to that shelter. Rule 3: when the Guardian accepts,
-- the card and its offers are theirs.
--
--   * A claim belongs to a Guardian or to a shelter, never both. A shelter's
--     claim has no guardian_id, so everything a person sees about "my offers",
--     savings and limits leaves it out without having to know about it.
--   * private.shelter_offer_claims keeps the pet and the staff member. Only the
--     shelter's active staff can read them, through the RPCs here.
--   * Offers for pets only. An offer for people belongs to a person's account.
--   * The business's limits apply to each pet. A limit per Guardian counts as a
--     limit per pet here. A pet's uses still count after it is adopted.
--   * When the pet leaves the shelter's care, by adoption or withdrawal, open
--     codes stop working. Used ones stay in the shelter's own history.
--   * The counter works as before: the same codes, checks, reversal and report.
--
-- Pledges stay switched off (private.giveback_pledge_switch). No money moves.
-- Lock order: organization, shelter pet, offer, version, pet; at the end of
-- custody: shelter pet, code, claim (the order confirm_redemption uses).

-------------------------------------------------------------------------------
-- 1. Whose claim it is
-------------------------------------------------------------------------------
alter table public.offer_claims
  alter column guardian_id drop not null,
  add column shelter_organization_id uuid references public.organizations(id) on delete restrict,
  add constraint offer_claims_one_holder check (num_nonnulls(guardian_id, shelter_organization_id) = 1),
  add constraint offer_claims_shelter_names_pet check (shelter_organization_id is null or pet_id is not null);
alter table public.redemptions
  alter column guardian_id drop not null,
  add column shelter_organization_id uuid references public.organizations(id) on delete restrict,
  add constraint redemptions_one_holder check (num_nonnulls(guardian_id, shelter_organization_id) = 1);
create index offer_claims_shelter_idx on public.offer_claims(shelter_organization_id, claimed_at desc)
  where shelter_organization_id is not null;
create index redemptions_shelter_idx on public.redemptions(shelter_organization_id, partner_organization_id)
  where shelter_organization_id is not null;
comment on column public.offer_claims.shelter_organization_id is
  '#607 S5: the shelter that claimed for a pet in its care. Exactly one of this and guardian_id is set.';
comment on column public.redemptions.shelter_organization_id is
  '#607 S5: copied from the claim. Exactly one of this and guardian_id is set.';

create table private.shelter_offer_claims (
  claim_id uuid primary key references public.offer_claims(id) on delete cascade,
  shelter_pet_id uuid not null references private.shelter_pets(id) on delete restrict,
  claimed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index shelter_offer_claims_pet on private.shelter_offer_claims(shelter_pet_id);
create index shelter_offer_claims_by on private.shelter_offer_claims(claimed_by);
alter table private.shelter_offer_claims enable row level security;
revoke all on table private.shelter_offer_claims from public, anon, authenticated;
comment on table private.shelter_offer_claims is
  '#607 S5: the shelter pet a claim was made for and the staff member who made it. RPCs only; businesses never see the staff member.';

-- Why the certified benefit applied: the pet's card stands on shelter custody.
alter table public.offer_claim_evidence_snapshots
  drop constraint offer_claim_evidence_snapshots_eligibility_basis_check,
  drop constraint offer_claim_evidence_snapshots_basis_shape,
  add constraint offer_claim_evidence_snapshots_eligibility_basis_check
    check (eligibility_basis in ('standard', 'adoption_record', 'compassionate_transition', 'shelter_custody')),
  add constraint offer_claim_evidence_snapshots_basis_shape check (
    (tier_applied = 'standard' and eligibility_basis = 'standard' and adoption_record_id is null and transition_id is null)
    or (tier_applied = 'certified' and eligibility_basis = 'adoption_record'
        and adoption_record_id is not null and transition_id is null)
    or (tier_applied = 'certified' and eligibility_basis = 'compassionate_transition'
        and adoption_record_id is not null and transition_id is not null)
    or (tier_applied = 'certified' and eligibility_basis = 'shelter_custody'
        and adoption_record_id is null and transition_id is null));

-------------------------------------------------------------------------------
-- 2. Rules
-------------------------------------------------------------------------------
create function private.s5_assert_staff(p_org uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.cl07_is_shelter_member(p_org, (select auth.uid())), false) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
end $$;

-- Does the pet's card stand on this shelter's custody?
create function private.s5_card_stands(p_sp private.shelter_pets) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pawsport_certificates c
                 where c.shelter_pet_id = p_sp.id and c.pet_id = p_sp.pet_id and private.s1_certificate_stands(c))
$$;

-- The benefit a pet in shelter care gets, or null and the reason:
-- people_offer | pet_inactive | demo_mismatch | card_not_active | no_benefit.
create function private.s5_choose_tier(p_offer public.offers, p_version_id uuid, p_sp private.shelter_pets)
returns table(tier text, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tier text;
  v_refusal text := case
    when p_offer.market_side is distinct from 'pets' then 'people_offer'
    when not exists (select 1 from public.pets p where p.id = p_sp.pet_id and p.record_status = 'active' and p.life_status = 'living')
      then 'pet_inactive'
    when p_sp.is_demo is distinct from private.m1_offer_demo_state(p_offer.id) then 'demo_mismatch'
    when not private.s5_card_stands(p_sp) then 'card_not_active'
  end;
begin
  if v_refusal is not null then
    return query select null::text, v_refusal;
    return;
  end if;
  select b.tier into v_tier from public.offer_version_benefits b
  where b.offer_version_id = p_version_id and b.tier in ('certified', 'standard')
  order by (b.tier = 'certified') desc limit 1;
  return query select v_tier, coalesce(v_tier, 'no_benefit');
end $$;

-- availability | per_pet | pledge_budget | null
create function private.s5_limit_reached(p_offer public.offers, p_version public.offer_versions, p_pet_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(private.ro09_limit_reached(p_offer, p_version, null, p_pet_id),
    case when p_version.per_user_limit is not null and (
      select count(*) from public.offer_claims c
      where c.offer_id = p_offer.id and c.pet_id = p_pet_id
        and private.claim_uses_allowance(c)) >= p_version.per_user_limit then 'per_pet' end)
$$;

-- Stops a shelter's code at the counter when the shelter may no longer use it.
-- Does nothing for a Guardian's claim. Shown to the counter as it is.
create function private.s5_assert_claim_usable(p_claim public.offer_claims) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_claim.shelter_organization_id is null then
    return;
  end if;
  if not exists (
    select 1 from private.shelter_offer_claims sc
    join private.shelter_pets s on s.id = sc.shelter_pet_id
    join public.organizations g on g.id = s.shelter_organization_id
    where sc.claim_id = p_claim.id and s.shelter_organization_id = p_claim.shelter_organization_id
      and s.pet_id = p_claim.pet_id and s.custody_status = 'in_care'
      and g.status = 'active' and g.verified_at is not null) then
    raise exception 'This code belongs to a shelter that cannot use it right now. Do not give the reward. The shelter can contact support.'
      using errcode = '23514', hint = 'shelter_not_active';
  end if;
end $$;

-- Every writer: a certified basis must match the claim's holder at insert time.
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
  if (new.eligibility_basis = 'shelter_custody') <> (v_claim.shelter_organization_id is not null) then
    raise exception 'Certified claim evidence needs the claim''s own holder' using errcode = '23514';
  end if;
  if new.eligibility_basis = 'shelter_custody' then
    if not exists (select 1 from private.shelter_offer_claims sc join private.shelter_pets s on s.id = sc.shelter_pet_id
                   where sc.claim_id = v_claim.id and s.shelter_organization_id = v_claim.shelter_organization_id
                     and s.pet_id = v_claim.pet_id and s.custody_status = 'in_care' and s.is_demo = v_claim.is_demo
                     and private.s5_card_stands(s)) then
      raise exception 'Certified claim evidence needs the pet in the shelter''s care' using errcode = '23514';
    end if;
    return new;
  end if;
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

-- The pet left the shelter's care: its open codes stop working. A code being
-- redeemed at this moment holds the locks and wins.
create function private.s5_end_custody() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_closed uuid[];
begin
  select array_agg(sc.claim_id) into v_ids from private.shelter_offer_claims sc where sc.shelter_pet_id = new.id;
  if v_ids is null then
    return null;
  end if;
  perform 1 from private.secure_tokens t
  where t.target_type = 'offer_claim' and t.target_id = any(v_ids) and t.purpose = 'guardian_redemption'
  order by t.id for update;
  with closed as (
    update public.offer_claims c set status = 'cancelled', cancelled_at = clock_timestamp()
    where c.id = any(v_ids) and c.status in ('claimed', 'reserved') returning c.id)
  select array_agg(id) into v_closed from closed;
  if v_closed is null then
    return null;
  end if;
  update private.secure_tokens t set revoked_at = clock_timestamp()
  where t.target_type = 'offer_claim' and t.target_id = any(v_closed) and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null;
  perform private.s1_audit((select auth.uid()), 'offer_codes_closed', new.id,
    jsonb_build_object('count', cardinality(v_closed), 'custody_status', new.custody_status));
  return null;
end $$;
create trigger shelter_pets_s5_end_custody after update of custody_status on private.shelter_pets
  for each row when (old.custody_status = 'in_care' and new.custody_status <> 'in_care')
  execute function private.s5_end_custody();

-------------------------------------------------------------------------------
-- 3. The counter and the business, with a shelter as the holder
-------------------------------------------------------------------------------
-- BA-1's lookup, plus the shelter check.
create or replace function private.d5_find_redeemable_token(p_code text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_token uuid;
  v_status text;
begin
  select t.id, g.status::text into v_token, v_status
  from private.secure_tokens t
  join public.offer_claims c on c.id = t.target_id and t.target_type = 'offer_claim'
  join public.offers o on o.id = c.offer_id
  join public.organizations g on g.id = o.organization_id
  where t.token_digest = private.d5_redeem_digest(p_code) and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null and (t.expires_at is null or t.expires_at > now())
    and c.status in ('claimed', 'reserved')
    and private.can_manage_org(o.organization_id, array['owner', 'administrator', 'publisher', 'member']);
  if v_token is not null and v_status <> 'active' then
    raise exception 'This business is paused on Shelter Pawtners, so this code cannot be used right now. Do not give the reward. The business owner can contact support.'
      using errcode = 'P0001', hint = 'business_not_active';
  end if;
  perform private.s5_assert_claim_usable(c)
  from public.offer_claims c join private.secure_tokens t on t.target_id = c.id
  where t.id = v_token;
  return v_token;
end $$;

-- As 20261231500000, for either holder.
create or replace function private.record_redemption(
  p_uid uuid, p_token_id uuid, c public.offer_claims, o public.offers,
  p_method text, p_location_id uuid, p_attribution jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r uuid := gen_random_uuid();
  relationship text;
  retail_minor bigint;
  paid_minor bigint;
  currency text;
  reference_kind text;
  reference_source text;
  evidence_ref text;
  customer_attestation text;
  evidence jsonb;
begin
  retail_minor := nullif(p_attribution->>'retail_amount_minor','')::bigint;
  paid_minor := nullif(p_attribution->>'paid_amount_minor','')::bigint;
  currency := upper(coalesce(nullif(trim(p_attribution->>'currency_code'),''),'USD'));
  reference_kind := nullif(trim(p_attribution->>'reference_value_kind'),'');
  reference_source := nullif(trim(p_attribution->>'reference_value_source'),'');
  evidence_ref := nullif(trim(p_attribution->>'evidence_reference'),'');
  customer_attestation := nullif(trim(p_attribution->>'partner_customer_attestation'),'');
  evidence := coalesce(p_attribution->'evidence_metadata','{}'::jsonb);

  if retail_minor is not null and retail_minor < 0 then raise exception 'Retail/reference amount cannot be negative'; end if;
  if paid_minor is not null and paid_minor < 0 then raise exception 'Paid amount cannot be negative'; end if;
  if currency !~ '^[A-Z]{3}$' then raise exception 'Currency code must be a three-letter ISO-style code'; end if;
  if jsonb_typeof(evidence) <> 'object' then raise exception 'Evidence metadata must be a JSON object'; end if;

  -- A shelter's claim counts only while the pet is in its care.
  perform private.s5_assert_claim_usable(c);

  -- The secure-token row serializes replay of one code. This advisory lock
  -- additionally serializes classification across *different* claims for the
  -- same Guardian + Partner organization.
  if c.is_demo then
    relationship := null;
  elsif c.shelter_organization_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(c.shelter_organization_id::text || ':' || o.organization_id::text, 0)
    );
    relationship := case when exists(
      select 1 from public.redemptions prior
      where prior.shelter_organization_id = c.shelter_organization_id
        and prior.partner_organization_id = o.organization_id
        and prior.status = 'confirmed'
        and prior.is_demo = false
    ) then 'returning' else 'first_known' end;
  else
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(c.guardian_id::text || ':' || o.organization_id::text, 0)
    );
    if exists(
      select 1 from public.redemptions prior
      where prior.guardian_id = c.guardian_id
        and prior.partner_organization_id = o.organization_id
        and prior.status = 'confirmed'
        and prior.is_demo = false
    ) then
      relationship := 'returning';
    else
      relationship := 'first_known';
    end if;
  end if;

  insert into public.redemptions(
    id, claim_id, offer_id, offer_version_id, guardian_id, shelter_organization_id, pet_id,
    partner_organization_id, organization_location_id, verification_method,
    confirmed_by, confirmed_at, status, is_demo,
    retail_amount_minor, paid_amount_minor, currency_code,
    reference_value_kind, reference_value_source, evidence_reference, evidence_metadata,
    shelterpawtners_relationship, partner_customer_attestation
  ) values (
    r, c.id, c.offer_id, c.offer_version_id, c.guardian_id, c.shelter_organization_id, c.pet_id,
    o.organization_id, p_location_id, p_method,
    p_uid, now(), 'confirmed', c.is_demo,
    retail_minor, paid_minor, currency,
    reference_kind, reference_source, evidence_ref, evidence,
    relationship, customer_attestation
  );

  update public.offer_claims set status = 'utilized' where id = c.id;
  update private.secure_tokens set used_at = now() where id = p_token_id;
  insert into public.redemption_events(redemption_id, event_type, actor_id, metadata)
    values (r, 'confirmed', p_uid, jsonb_build_object('relationship', relationship));
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (p_uid, 'redemption.confirm', 'redemption', r, 'success',
      jsonb_build_object('claim_id', c.id, 'offer_version_id', c.offer_version_id, 'relationship', relationship, 'method', p_method));
  return r;
end $$;

-- As 20261231510000. guardian_name is the shelter's name on a shelter's claim;
-- the pet's name is the shelter's own copy, not a later Guardian's.
create or replace function public.business_offer_claims(p_organization_id uuid, p_limit integer default 25,
                                             p_before timestamptz default null, p_before_claim_id uuid default null)
returns table(claim_id uuid, offer_id uuid, offer_title text, guardian_name text, pet_name text,
              claimed_at timestamptz, expires_at timestamptz, display_state text, redeemed_at timestamptz,
              redeem_code text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Limit must be between 1 and 100' using errcode = '22023';
  end if;
  if p_before_claim_id is not null and p_before is null then
    raise exception 'p_before_claim_id needs p_before' using errcode = '22023';
  end if;
  return query
  select c.id, o.id, v.title, 
         case when c.shelter_organization_id is not null then s.public_name
              else private.short_guardian_name(g.first_name, g.last_name, g.full_name) end,
         coalesce(sp.pet_name, p.name),
         c.claimed_at, least(c.expires_at, v.ends_at),
         case
           when r.status = 'confirmed' then 'redeemed'
           when r.status = 'reversed' then 'reversed'
           when r.status = 'disputed' then 'disputed'
           when c.status = 'utilized' then 'redeemed'
           when c.status = 'cancelled' then 'cancelled'
           when c.status in ('expired', 'no_show') then 'expired'
           when least(c.expires_at, v.ends_at) <= now() then 'expired'
           else 'claimed'
         end,
         r.confirmed_at,
         case when r.id is not null then private.open_offer_code(c.id) end
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  left join public.profiles g on g.id = c.guardian_id
  left join public.pets p on p.id = c.pet_id
  left join public.organizations s on s.id = c.shelter_organization_id
  left join private.shelter_offer_claims sc on sc.claim_id = c.id
  left join private.shelter_pets sp on sp.id = sc.shelter_pet_id
  left join lateral (
    select x.id, x.status, x.confirmed_at from public.redemptions x
    where x.claim_id = c.id and x.status <> 'pending'
    order by x.created_at desc, x.id desc limit 1
  ) r on true
  where o.organization_id = p_organization_id
    and (p_before is null or c.claimed_at < p_before
         or (p_before_claim_id is not null and c.claimed_at = p_before and c.id > p_before_claim_id))
  order by c.claimed_at desc, c.id
  limit p_limit;
end $$;

-- As 20261231520000, and a card that stands on shelter custody counts: the
-- pledge goes to the shelter that holds the pet.
create or replace function private.sheltercard_recipient(p_claim_id uuid, p_pet_id uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid;
  v_name text;
begin
  select coalesce(k.shelter_organization_id, a.shelter_organization_id), coalesce(k.shelter_name, a.shelter_name)
    into v_org, v_name
  from public.pawsport_certificates k
  left join public.pet_adoption_records a on a.id = k.adoption_record_id
  where k.pet_id = coalesce(p_pet_id, (
      select proof.pet_id from public.offer_claim_evidence_snapshots s
      join public.pet_adoption_records proof on proof.id = s.adoption_record_id
      where s.claim_id = p_claim_id))
    and private.s1_certificate_stands(k) and not k.is_demo and not coalesce(a.is_demo, false)
  order by k.issued_at desc, k.id limit 1;
  if not found then return null; end if;
  return private.recipient_for_shelter(v_org, v_name);
end $$;

-------------------------------------------------------------------------------
-- 4. Shelter staff
-------------------------------------------------------------------------------
-- Every open offer for pets, with what this pet gets. open_claim_id is a code
-- the shelter already has for this pet and offer.
create function public.list_shelter_pet_offers(p_shelter_pet_id uuid)
returns table(offer_id uuid, offer_version_id uuid, business_name text, business_logo_path text,
              title text, summary text, terms text, redemption_instructions text, disclosure text,
              applicability text[], scope_kind text, scope_group_name text, scope_item_names text[],
              ends_at timestamptz, open_ended boolean,
              tier text, benefit jsonb, claimable boolean, reason text, limit_reached text, open_claim_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets;
begin
  select s.* into v_sp from private.shelter_pets s where s.id = p_shelter_pet_id;
  perform private.s5_assert_staff(v_sp.shelter_organization_id);
  if v_sp.custody_status <> 'in_care' then
    raise exception 'This pet is no longer in the shelter''s care' using errcode = '23514', hint = v_sp.custody_status;
  end if;
  return query
  select o.id, v.id, pr.business_name, private.public_business_logo_path(g.id, g.logo_path),
         pr.title, pr.summary, pr.terms, pr.redemption_instructions, pr.disclosure,
         pr.applicability, pr.scope_kind, pr.scope_group_name, pr.scope_item_names, pr.ends_at, pr.open_ended,
         ch.tier, case when ch.tier is not null then private.db1a_benefit_json(v.id, ch.tier) end,
         ch.tier is not null and l.reached is null, ch.reason, l.reached,
         (select c.id from public.offer_claims c join private.shelter_offer_claims sc on sc.claim_id = c.id
          where sc.shelter_pet_id = v_sp.id and c.offer_id = o.id
            and c.status in ('claimed', 'reserved') and c.expires_at > now()
          order by c.claimed_at desc, c.id limit 1)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) pr
  cross join lateral private.s5_choose_tier(o, v.id, v_sp) ch
  cross join lateral (select private.s5_limit_reached(o, v, v_sp.pet_id) reached) l
  where o.market_side = 'pets' and o.status = 'active' and private.if05_offer_open(o, v)
    and private.m1_offer_demo_state(o.id) = v_sp.is_demo
  order by pr.business_name, pr.title, o.id
  limit 200;
end $$;

-- As claim_structured_offer, for a pet in the shelter's care.
create function public.claim_shelter_pet_offer(
  p_shelter_pet_id uuid, p_offer_id uuid, p_item_id uuid default null,
  p_expected_offer_version_id uuid default null, p_expected_tier text default null
) returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
                offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
                shelter_pet_id uuid, pet_name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  -- Checks staff membership and custody, and holds the pet's custody record.
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_offer public.offers;
  v_version public.offer_versions;
  v_scope public.offer_version_scopes;
  v_choice record;
  v_limit text;
  v_item uuid;
  v_claim uuid := gen_random_uuid();
  v_token uuid := gen_random_uuid();
  v_raw text;
  v_attempt integer := 0;
  v_expires timestamptz;
begin
  if p_expected_tier is not null and p_expected_tier not in ('standard', 'certified') then
    raise exception 'Expected tier must be standard or certified' using errcode = '22023';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if not coalesce(private.if05_offer_open(v_offer, v_version), false) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  if p_expected_offer_version_id is not null and p_expected_offer_version_id <> v_version.id then
    raise exception 'This offer changed. Review it before claiming.' using errcode = '23514', hint = 'preview_changed';
  end if;
  perform 1 from public.pets p where p.id = v_sp.pet_id for share;

  select t.* into v_choice from private.s5_choose_tier(v_offer, v_version.id, v_sp) t;
  if v_choice.tier is null then
    raise exception '%', case v_choice.reason
        when 'people_offer' then 'This offer is for people, so it cannot be used on a pet''s ShelterCARD'
        when 'card_not_active' then 'This pet''s ShelterCARD is not active'
        else 'This pet cannot be used for this offer' end
      using errcode = '23514', hint = case v_choice.reason
        when 'people_offer' then 'people_offer' when 'card_not_active' then 'card_not_active' else 'pet_ineligible' end,
        detail = v_choice.reason;
  end if;
  if p_expected_tier is not null and p_expected_tier <> v_choice.tier then
    raise exception 'The benefit for this offer changed. Review it before claiming.' using errcode = '23514',
      hint = 'preview_changed', detail = v_choice.reason;
  end if;
  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_version.id;
  v_item := private.r3_claim_item(v_version.id, p_item_id);

  -- Under the offer row lock, so simultaneous claims are counted in turn.
  v_limit := private.s5_limit_reached(v_offer, v_version, v_sp.pet_id);
  if v_limit is not null then
    raise exception '%', case v_limit
        when 'availability' then 'Every use of this offer is gone'
        when 'pledge_budget' then 'Offer paused: this month''s shelter pledge budget is used up'
        else 'This pet has already used this offer as often as it allows' end
      using errcode = '23514', hint = v_limit;
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  loop
    v_raw := private.d5_new_redeem_code();
    v_attempt := v_attempt + 1;
    begin
      insert into private.secure_tokens(id, purpose, token_digest, sealed_code, target_type, target_id, expires_at, created_by)
      values (v_token, 'guardian_redemption', private.d5_redeem_digest(v_raw), private.seal_offer_code(v_claim, v_raw),
              'offer_claim', v_claim, v_expires, v_uid);
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;
  insert into public.offer_claims(id, offer_id, offer_version_id, shelter_organization_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_sp.shelter_organization_id, v_sp.pet_id, 'claimed', v_expires, v_token, v_sp.is_demo);
  insert into private.shelter_offer_claims(claim_id, shelter_pet_id, claimed_by) values (v_claim, v_sp.id, v_uid);
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision,
    eligibility_basis)
  select v_claim, v_offer.id, v_version.id, v_offer.organization_id, v_offer.market_side,
    v_choice.tier, b.id, v_scope.scope_kind, v_scope.item_group_id,
    (select g.revision from public.catalog_item_groups g where g.id = v_scope.item_group_id),
    v_item, (select i.revision from public.catalog_items i where i.id = v_item),
    case v_choice.tier when 'certified' then 'shelter_custody' else 'standard' end
  from public.offer_version_benefits b where b.offer_version_id = v_version.id and b.tier = v_choice.tier;

  perform private.s1_audit(v_uid, 'offer_claimed', v_sp.id,
    jsonb_build_object('claim_id', v_claim, 'offer_id', v_offer.id, 'version_id', v_version.id, 'tier', v_choice.tier));
  return query select v_claim, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4), v_expires, v_choice.tier,
    private.db1a_benefit_json(v_version.id, v_choice.tier), v_version.id, v_version.ends_at, v_version.open_ended,
    v_sp.id, v_sp.pet_name;
end $$;

-- Opens the code of a claim again, for any active staff member of that shelter,
-- while it can still be used.
create function public.shelter_claim_code(p_claim_id uuid)
returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
              offer_title text, shelter_pet_id uuid, pet_name text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_claim public.offer_claims;
  v_sp private.shelter_pets;
begin
  select c.* into v_claim from public.offer_claims c where c.id = p_claim_id;
  -- Same answer for an unknown claim, a Guardian's and another shelter's.
  perform private.s5_assert_staff(v_claim.shelter_organization_id);
  select s.* into v_sp from private.shelter_pets s
  where s.id = (select sc.shelter_pet_id from private.shelter_offer_claims sc where sc.claim_id = v_claim.id);
  if v_claim.status not in ('claimed', 'reserved') or v_claim.expires_at <= now() or v_sp.custody_status <> 'in_care' then
    raise exception 'This claim is no longer open' using errcode = '23514', hint = 'claim_closed';
  end if;
  perform private.s1_audit((select auth.uid()), 'offer_code_opened', v_sp.id, jsonb_build_object('claim_id', v_claim.id));
  return query
  select v_claim.id, private.open_offer_code(v_claim.id), v_claim.expires_at, e.tier_applied,
         private.db1a_benefit_json(e.offer_version_id, e.tier_applied), v.title, v_sp.id, v_sp.pet_name
  from public.offer_claim_evidence_snapshots e
  join public.offer_versions v on v.id = e.offer_version_id
  where e.claim_id = v_claim.id;
end $$;

-- The shelter's own claims, newest first, for one pet or all. They stay listed
-- after the pet is adopted, with the shelter's copy of its name. A Guardian's
-- claims are never here. No codes.
-- display_state: claimed | redeemed | reversed | disputed | cancelled | expired.
create function public.list_shelter_offer_claims(
  p_shelter_organization_id uuid, p_shelter_pet_id uuid default null, p_limit integer default 50,
  p_before timestamptz default null, p_before_claim_id uuid default null)
returns table(claim_id uuid, shelter_pet_id uuid, pet_name text, offer_id uuid, offer_title text, business_name text,
              tier_applied text, claimed_by_name text, claimed_at timestamptz, expires_at timestamptz,
              display_state text, redeemed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.s5_assert_staff(p_shelter_organization_id);
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Limit must be between 1 and 100' using errcode = '22023';
  end if;
  if p_before_claim_id is not null and p_before is null then
    raise exception 'p_before_claim_id needs p_before' using errcode = '22023';
  end if;
  return query
  select c.id, s.id, s.pet_name, c.offer_id, v.title, g.public_name, e.tier_applied,
         nullif(btrim(f.full_name), ''), c.claimed_at, c.expires_at,
         case
           when r.status = 'confirmed' or (r.status is null and c.status = 'utilized') then 'redeemed'
           when r.status in ('reversed', 'disputed') then r.status
           when c.status = 'cancelled' then 'cancelled'
           when c.status in ('expired', 'no_show') or c.expires_at <= now() then 'expired'
           else 'claimed'
         end,
         r.confirmed_at
  from public.offer_claims c
  join private.shelter_offer_claims sc on sc.claim_id = c.id
  join private.shelter_pets s on s.id = sc.shelter_pet_id
  join public.offers o on o.id = c.offer_id
  join public.organizations g on g.id = o.organization_id
  join public.offer_versions v on v.id = c.offer_version_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  left join public.profiles f on f.id = sc.claimed_by
  left join lateral (
    select x.status, x.confirmed_at from public.redemptions x
    where x.claim_id = c.id and x.status <> 'pending'
    order by x.created_at desc, x.id desc limit 1
  ) r on true
  where c.shelter_organization_id = p_shelter_organization_id
    and (p_shelter_pet_id is null or s.id = p_shelter_pet_id)
    and (p_before is null or c.claimed_at < p_before
         or (p_before_claim_id is not null and c.claimed_at = p_before and c.id > p_before_claim_id))
  order by c.claimed_at desc, c.id
  limit p_limit;
end $$;

-------------------------------------------------------------------------------
-- 5. The administrator's transactions, with the shelter that holds a claim
-------------------------------------------------------------------------------
-- As 20270101100000, plus the last two columns. member_id is null on them.
drop function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer);
create function public.platform_transactions(p_organization_id uuid default null, p_offer_id uuid default null,
                                             p_member_id uuid default null, p_state text default null,
                                             p_from date default null, p_to date default null,
                                             p_limit integer default 50, p_offset integer default 0)
returns table(claim_id uuid, redemption_id uuid, offer_id uuid, offer_title text, organization_id uuid, business_name text,
              member_id uuid, member_name text, pet_id uuid, pet_name text, tier_applied text,
              state text, claimed_at timestamptz, expires_at timestamptz,
              redeemed_at timestamptz, redeemed_by_name text, redemption_method text,
              retail_amount_minor bigint, paid_amount_minor bigint, currency_code text,
              reversed_at timestamptz, reversal_reason text, can_reverse boolean, total_count bigint,
              shelter_organization_id uuid, shelter_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if p_state is not null and p_state not in ('claimed', 'redeemed', 'reversed', 'disputed', 'expired', 'cancelled') then
    raise exception 'Unknown transaction state' using errcode = '22023';
  end if;
  return query
  with listed as (
    select c.id, c.offer_id, c.guardian_id, c.shelter_organization_id, c.pet_id, c.claimed_at, least(c.expires_at, v.ends_at) as closes_at,
           v.title, g.id as org_id, g.public_name,
           r.id as redemption_id, r.status as redemption_status, r.confirmed_at, r.confirmed_by, r.verification_method,
           r.retail_amount_minor, r.paid_amount_minor, r.currency_code,
           case
             when r.status = 'confirmed' then 'redeemed'
             when r.status in ('reversed', 'disputed') then r.status
             when c.status = 'utilized' then 'redeemed'
             when c.status = 'cancelled' then 'cancelled'
             when c.status in ('expired', 'no_show') then 'expired'
             when least(c.expires_at, v.ends_at) <= now() then 'expired'
             else 'claimed'
           end as state
    from public.offer_claims c
    join public.offers o on o.id = c.offer_id
    join public.organizations g on g.id = o.organization_id
    join public.offer_versions v on v.id = c.offer_version_id
    left join lateral (
      select x.* from public.redemptions x where x.claim_id = c.id and x.status <> 'pending'
      order by x.created_at desc, x.id desc limit 1) r on true
    where not c.is_demo and private.crm_is_partner(g)
      and (p_organization_id is null or g.id = p_organization_id)
      and (p_offer_id is null or c.offer_id = p_offer_id)
      and (p_member_id is null or c.guardian_id = p_member_id)
      -- Whole days in Detroit, both ends included, by the day of the claim.
      and (p_from is null or c.claimed_at >= p_from::timestamp at time zone 'America/Detroit')
      and (p_to is null or c.claimed_at < (p_to + 1)::timestamp at time zone 'America/Detroit')
  ), page as (
    select l.*, count(*) over () as total from listed l
    where p_state is null or l.state = p_state
    order by l.claimed_at desc, l.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.redemption_id, l.offer_id, l.title, l.org_id, l.public_name,
         l.guardian_id, nullif(btrim(m.full_name), ''), l.pet_id, t.name, e.tier_applied,
         l.state, l.claimed_at, l.closes_at,
         l.confirmed_at, nullif(btrim(s.full_name), ''), l.verification_method,
         l.retail_amount_minor, l.paid_amount_minor, l.currency_code::text,
         ev.created_at, ev.reason, coalesce(l.redemption_status = 'confirmed', false), l.total,
         l.shelter_organization_id, h.public_name
  from page l
  left join public.profiles m on m.id = l.guardian_id
  left join public.organizations h on h.id = l.shelter_organization_id
  left join public.pets t on t.id = l.pet_id
  left join public.profiles s on s.id = l.confirmed_by
  left join public.offer_claim_evidence_snapshots e on e.claim_id = l.id
  left join lateral (
    select x.created_at, x.reason from public.redemption_events x
    where x.redemption_id = l.redemption_id and x.event_type = 'reversed' order by x.id desc limit 1) ev on true
  order by l.claimed_at desc, l.id;
end $$;
comment on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) is
  '#607: every claim and its redemption for an administrator, newest first, at most 100 a page. Never returns a code.';
revoke all on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) from public, anon;
grant execute on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) to authenticated;

-------------------------------------------------------------------------------
-- 6. Grants
-------------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.s5_assert_staff(uuid)', 'private.s5_card_stands(private.shelter_pets)',
    'private.s5_choose_tier(public.offers, uuid, private.shelter_pets)',
    'private.s5_limit_reached(public.offers, public.offer_versions, uuid)',
    'private.s5_assert_claim_usable(public.offer_claims)', 'private.s5_end_custody()']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.list_shelter_pet_offers(uuid)', 'public.claim_shelter_pet_offer(uuid, uuid, uuid, uuid, text)',
    'public.shelter_claim_code(uuid)', 'public.list_shelter_offer_claims(uuid, uuid, integer, timestamptz, uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

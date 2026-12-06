-- D5 (#403): a short redemption code a person can read out and type.
--
--   * claim_structured_offer issues an 8-character code from a 31-character
--     alphabet without 0/O or 1/I/L, returned as XXXX-XXXX (#355 CLAUDE-18).
--     Only the sha256 digest of the normalized code is stored, as before.
--   * validate_redemption_code and confirm_redemption accept the code in any
--     case, with or without the hyphen or spaces.
--   * Legacy 64-hex codes issued before D5 keep working until they are used or
--     expire (each expires with its claim window). No new legacy code is issued.
--   * A code is only found for a business the caller works for. A code of
--     another business reads exactly like a wrong code.
--   * Limited attempts. Each code a business user enters that is not valid for
--     them is recorded in private.audit_events (redemption.code_rejected).
--     After 10 rejections by one user in 15 minutes, or 30 for one business in
--     an hour, code entry is refused (P0001, hint too_many_attempts) until the
--     window passes. 31^8 codes make guessing hopeless at that rate.
--   * confirm_redemption only confirms a code the same user validated in the
--     last 30 minutes (validate is the counted entry point); anything else
--     reads as an invalid code.
--   * The claim result and the new offer_claim_details read add what the
--     claim-details screen shows: pet name and photo, the offer's end date
--     and its No expiration choice (D6).

-------------------------------------------------------------------------------
-- 1. Code helpers
-------------------------------------------------------------------------------
create function private.d5_redeem_alphabet() returns text
language sql immutable set search_path = '' as $$ select '23456789ABCDEFGHJKMNPQRSTUVWXYZ'::text $$;
revoke all on function private.d5_redeem_alphabet() from public, anon, authenticated;

-- 8 characters, uniform over the alphabet (rejection sampling, no modulo bias).
create function private.d5_new_redeem_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet text := private.d5_redeem_alphabet();
  v_n integer := length(v_alphabet);
  v_limit integer := 256 - (256 % length(v_alphabet));
  v_bytes bytea;
  v_byte integer;
  v_code text := '';
  i integer;
begin
  while length(v_code) < 8 loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0 .. 15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < v_limit and length(v_code) < 8 then
        v_code := v_code || substr(v_alphabet, (v_byte % v_n) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end $$;
revoke all on function private.d5_new_redeem_code() from public, anon, authenticated;

-- The kind of code entered: 'short', 'legacy' or 'malformed'.
create function private.d5_code_format(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_code is null or length(p_code) > 200 then 'malformed'
    when regexp_replace(p_code, '[[:space:]-]', '', 'g') ~ '^[0-9a-fA-F]{64}$' then 'legacy'
    when upper(regexp_replace(p_code, '[[:space:]-]', '', 'g')) ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then 'short'
    else 'malformed'
  end
$$;
revoke all on function private.d5_code_format(text) from public, anon, authenticated;

-- Digest of the normalized code, or null when it cannot be a code.
create function private.d5_redeem_digest(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case private.d5_code_format(p_code)
    when 'short' then encode(extensions.digest(upper(regexp_replace(p_code, '[[:space:]-]', '', 'g')), 'sha256'), 'hex')
    when 'legacy' then encode(extensions.digest(lower(regexp_replace(p_code, '[[:space:]-]', '', 'g')), 'sha256'), 'hex')
  end
$$;
revoke all on function private.d5_redeem_digest(text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Limited attempts
-------------------------------------------------------------------------------
create index audit_events_code_rejected_idx on private.audit_events(created_at, actor_id)
  where action = 'redemption.code_rejected';

-- Businesses the caller works for, recorded with each rejection.
create function private.d5_caller_business_ids(p_uid uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct m.organization_id order by m.organization_id), '{}')
  from public.organization_memberships m
  where m.user_id = p_uid and m.status = 'active'
    and m.role in ('owner', 'administrator', 'publisher', 'member')
$$;
revoke all on function private.d5_caller_business_ids(uuid) from public, anon, authenticated;

-- CLAUDE-18 limits, kept in this one place.
create function private.d5_assert_code_entry_allowed(p_uid uuid, p_business_ids uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
begin
  -- Serialize one user's entries so parallel guesses count against each other.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('d5_code_entry:' || p_uid::text, 0));
  if (select count(*) from private.audit_events a
      where a.action = 'redemption.code_rejected' and a.actor_id = p_uid
        and a.created_at > now() - interval '15 minutes') >= 10
     or exists (
       select 1 from unnest(p_business_ids) b(id)
       where (select count(*) from private.audit_events a
              where a.action = 'redemption.code_rejected' and a.created_at > now() - interval '1 hour'
                and a.context->'organization_ids' ? b.id::text) >= 30) then
    raise exception 'Too many incorrect codes. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_attempts';
  end if;
end $$;
revoke all on function private.d5_assert_code_entry_allowed(uuid, uuid[]) from public, anon, authenticated;

-- The live claim a code opens for the caller's business, or null.
create function private.d5_find_redeemable_token(p_code text) returns uuid
language sql stable set search_path = '' as $$
  select t.id
  from private.secure_tokens t
  join public.offer_claims c on c.id = t.target_id and t.target_type = 'offer_claim'
  join public.offers o on o.id = c.offer_id
  where t.token_digest = private.d5_redeem_digest(p_code) and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null and (t.expires_at is null or t.expires_at > now())
    and c.status in ('claimed', 'reserved')
    and private.can_manage_org(o.organization_id, array['owner', 'administrator', 'publisher', 'member'])
$$;
revoke all on function private.d5_find_redeemable_token(text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Business: validate, then confirm
-------------------------------------------------------------------------------
-- Same signature and result as IF-05. Now volatile: it records each entry.
create or replace function public.validate_redemption_code(p_code text)
returns table(claim_id uuid, offer_title text, business_name text, expires_at timestamptz, status text,
              tier_applied text, certified_shelter_pet boolean, benefit jsonb)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_businesses uuid[];
  v_token uuid;
  v_claim public.offer_claims;
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  v_businesses := private.d5_caller_business_ids(v_uid);
  perform private.d5_assert_code_entry_allowed(v_uid, v_businesses);
  v_token := private.d5_find_redeemable_token(p_code);
  if v_token is null then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'redemption.code_rejected', 'redemption_code', null, 'rejected',
            jsonb_build_object('organization_ids', to_jsonb(v_businesses), 'format', private.d5_code_format(p_code)));
    return;
  end if;
  select c.* into v_claim from public.offer_claims c join private.secure_tokens t on t.target_id = c.id where t.id = v_token;
  select o.organization_id into v_org from public.offers o where o.id = v_claim.offer_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'redemption.code_checked', 'offer_claim', v_claim.id, 'success',
          jsonb_build_object('organization_id', v_org, 'format', private.d5_code_format(p_code)));
  return query
  select c.id, v.title, g.public_name, c.expires_at, c.status,
         e.tier_applied, coalesce(e.tier_applied = 'certified', false),
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.organizations g on g.id = o.organization_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  where c.id = v_claim.id;
end $$;
revoke all on function public.validate_redemption_code(text) from public, anon;
grant execute on function public.validate_redemption_code(text) to authenticated;

create or replace function public.confirm_redemption(
  p_code text,
  p_location_id uuid default null,
  p_attribution jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_token uuid;
  t private.secure_tokens;
  c public.offer_claims;
  o public.offers;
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
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_attribution is null then
    p_attribution := '{}'::jsonb;
  end if;
  if jsonb_typeof(p_attribution) <> 'object' then
    raise exception 'Attribution must be a JSON object';
  end if;
  perform private.d5_assert_code_entry_allowed(v_uid, private.d5_caller_business_ids(v_uid));

  v_token := private.d5_find_redeemable_token(p_code);
  select tk.* into t from private.secure_tokens tk where tk.id = v_token for update;
  if t.id is not null then
    select cl.* into c from public.offer_claims cl where cl.id = t.target_id for update;
    select ofr.* into o from public.offers ofr where ofr.id = c.offer_id;
  end if;
  -- Re-check under the locks, and require this user's recent validation.
  if t.id is null or t.revoked_at is not null or t.used_at is not null
     or (t.expires_at is not null and t.expires_at <= now())
     or c.id is null or c.status not in ('claimed', 'reserved')
     or not private.can_manage_org(o.organization_id, array['owner','administrator','publisher','member'])
     or not exists (select 1 from private.audit_events a
                    where a.action = 'redemption.code_checked' and a.actor_id = v_uid
                      and a.target_type = 'offer_claim' and a.target_id = c.id and a.outcome = 'success'
                      and a.created_at > now() - interval '30 minutes') then
    raise exception 'Code is invalid, expired, or already used' using hint = 'code_invalid';
  end if;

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

  -- The secure-token row serializes replay of one code. This advisory lock
  -- additionally serializes classification across *different* claims for the
  -- same Guardian + Partner organization.
  if c.is_demo then
    relationship := null;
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
    id, claim_id, offer_id, offer_version_id, guardian_id, pet_id,
    partner_organization_id, organization_location_id, verification_method,
    confirmed_by, confirmed_at, status, is_demo,
    retail_amount_minor, paid_amount_minor, currency_code,
    reference_value_kind, reference_value_source, evidence_reference, evidence_metadata,
    shelterpawtners_relationship, partner_customer_attestation
  ) values (
    r, c.id, c.offer_id, c.offer_version_id, c.guardian_id, c.pet_id,
    o.organization_id, p_location_id, 'opaque_code',
    v_uid, now(), 'confirmed', c.is_demo,
    retail_minor, paid_minor, currency,
    reference_kind, reference_source, evidence_ref, evidence,
    relationship, customer_attestation
  );

  update public.offer_claims set status = 'utilized' where id = c.id;
  update private.secure_tokens set used_at = now() where id = t.id;
  insert into public.redemption_events(redemption_id, event_type, actor_id, metadata)
    values (r, 'confirmed', v_uid, jsonb_build_object('relationship', relationship));
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'redemption.confirm', 'redemption', r, 'success',
      jsonb_build_object('claim_id', c.id, 'offer_version_id', c.offer_version_id, 'relationship', relationship));
  return r;
end $$;
revoke all on function public.confirm_redemption(text, uuid, jsonb) from public, anon;
grant execute on function public.confirm_redemption(text, uuid, jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 4. Guardian: claim with a short code, and the claim details
-------------------------------------------------------------------------------
-- Pet name and photo for a claim, only while the caller is still a Guardian.
create function private.d5_claim_pet(p_pet_id uuid, p_uid uuid)
returns table(pet_name text, pet_photo_path text)
language sql stable set search_path = '' as $$
  select p.name, coalesce(nullif(p.primary_photo_path, ''), nullif(p.photo_path, ''))
  from public.pets p
  where p.id = p_pet_id and private.is_active_guardian(p_pet_id, p_uid, array['primary', 'co_guardian'])
$$;
revoke all on function private.d5_claim_pet(uuid, uuid) from public, anon, authenticated;

drop function public.claim_structured_offer(uuid, uuid, uuid, uuid, text);

create function public.claim_structured_offer(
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
  v_used integer;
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
    -- Lock order: offer, version, pet. Revocation and guardianship changes wait.
    perform 1 from public.pets p where p.id = p_pet_id for share;
  end if;

  select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, p_pet_id, v_uid) c;
  if v_choice.tier is null then
    if v_choice.reason = 'pet_required' then
      raise exception 'Choose your adopted pet to claim this offer' using errcode = '23514', hint = 'pet_required';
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

  -- Limits. Per-pet limits count the pet's claims across all its Guardians (E8).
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
  values (v_claim, v_offer.id, v_version.id, v_uid, p_pet_id, 'claimed', v_expires, v_token, v_demo);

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
         p_pet_id, pp.pet_name, pp.pet_photo_path
  from (select 1) one
  left join private.d5_claim_pet(p_pet_id, v_uid) pp on true;
end $$;
revoke all on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) to authenticated;

-- The caller's own claim, for the claim-details screen. Empty when the claim
-- is not the caller's. The code itself is never stored, so it is not returned.
create function public.offer_claim_details(p_claim_id uuid)
returns table(claim_id uuid, status text, claimed_at timestamptz, expires_at timestamptz,
              offer_id uuid, offer_version_id uuid, offer_title text, business_name text,
              redemption_instructions text, offer_ends_at timestamptz, offer_open_ended boolean,
              tier_applied text, benefit jsonb, pet_id uuid, pet_name text, pet_photo_path text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.status, c.claimed_at, c.expires_at,
         c.offer_id, c.offer_version_id, v.title, g.public_name,
         v.redemption_instructions, v.ends_at, v.open_ended,
         e.tier_applied,
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         c.pet_id, pp.pet_name, pp.pet_photo_path
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.organizations g on g.id = o.organization_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  left join lateral private.d5_claim_pet(c.pet_id, (select auth.uid())) pp on true
  where c.id = p_claim_id and c.guardian_id = (select auth.uid())
$$;
revoke all on function public.offer_claim_details(uuid) from public, anon;
grant execute on function public.offer_claim_details(uuid) to authenticated;

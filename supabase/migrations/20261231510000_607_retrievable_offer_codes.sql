-- #607, owner rule of 2026-12-30 (D-059 row 21): a Guardian can open their offer
-- code any time.
--
--   * Each code is kept encrypted (AES-256) next to its digest. The key is random,
--     is created here and lives only in Supabase Vault. No API role can read the
--     table, the key or the helpers.
--   * guardian_claim_code reads the code back, for the claim's own Guardian only.
--   * Replacing a code is gone. reissue_claim_code now works once, and only for a
--     claim whose code was stored as a digest before this change.
--   * business_offer_claims lists a business's claimed offers with first name,
--     last initial and pet. The code appears only after it was redeemed.
--   * Only confirm_redemption marks an offer used, as before.
--
-- A schema dump does not carry the Vault key. If it is ever lost, codes still
-- redeem (the digest decides) and each open claim can get one new code.

create extension if not exists supabase_vault with schema vault;

-------------------------------------------------------------------------------
-- 1. Sealing and opening
-------------------------------------------------------------------------------
alter table private.secure_tokens add column sealed_code bytea;
comment on column private.secure_tokens.sealed_code is
  'The redemption code, encrypted with the Vault secret offer_code_key and bound to its claim. Null for codes issued before #607.';

create function private.offer_code_key() returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'offer_code_key'
$$;
revoke all on function private.offer_code_key() from public, anon, authenticated;

create function private.ensure_offer_code_key() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_key text := private.offer_code_key();
begin
  if v_key is null then
    begin
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'offer_code_key',
                                  'Encrypts Guardian offer codes (private.secure_tokens.sealed_code). Do not rotate or delete.');
    exception when unique_violation then
      null; -- another claim created it first
    end;
    select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'offer_code_key';
  end if;
  return v_key;
end $$;
revoke all on function private.ensure_offer_code_key() from public, anon, authenticated;
do $$ begin perform private.ensure_offer_code_key(); end $$;

-- The claim id is sealed with the code, so a copied value never opens for
-- another claim.
create function private.seal_offer_code(p_claim_id uuid, p_code text) returns bytea
language sql volatile security definer set search_path = '' as $$
  select extensions.pgp_sym_encrypt(p_claim_id::text || ':' || p_code, private.ensure_offer_code_key(), 'cipher-algo=aes256')
$$;
revoke all on function private.seal_offer_code(uuid, text) from public, anon, authenticated;

-- The claim's current code as XXXX-XXXX, or null when it cannot be read back.
create function private.open_offer_code(p_claim_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sealed bytea;
  v_plain text;
begin
  select t.sealed_code into v_sealed
  from public.offer_claims c
  join private.secure_tokens t on t.id = c.token_id and t.target_type = 'offer_claim' and t.target_id = c.id
  where c.id = p_claim_id;
  if v_sealed is null then
    return null;
  end if;
  begin
    v_plain := extensions.pgp_sym_decrypt(v_sealed, private.offer_code_key());
  exception when external_routine_invocation_exception then
    return null; -- wrong key or damaged data
  end;
  if split_part(v_plain, ':', 1) <> p_claim_id::text then
    return null;
  end if;
  v_plain := split_part(v_plain, ':', 2);
  return substr(v_plain, 1, 4) || '-' || substr(v_plain, 5, 4);
end $$;
revoke all on function private.open_offer_code(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. The Guardian opens their code
-------------------------------------------------------------------------------
create function private.claim_code_row(p_claim_id uuid, p_uid uuid, p_code text)
returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
              offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
              pet_id uuid, pet_name text, pet_photo_path text)
language sql stable set search_path = '' as $$
  select c.id, p_code, c.expires_at, e.tier_applied,
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         v.id, v.ends_at, v.open_ended, c.pet_id, pp.pet_name, pp.pet_photo_path
  from public.offer_claims c
  join public.offer_versions v on v.id = c.offer_version_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  left join lateral private.d5_claim_pet(c.pet_id, p_uid) pp on true
  where c.id = p_claim_id
$$;
revoke all on function private.claim_code_row(uuid, uuid, text) from public, anon, authenticated;

-- redeem_code is null for a code stored only as a digest.
create function public.guardian_claim_code(p_claim_id uuid)
returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
              offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
              pet_id uuid, pet_name text, pet_photo_path text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.offer_claims c where c.id = p_claim_id and c.guardian_id = v_uid) then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  return query select * from private.claim_code_row(p_claim_id, v_uid, private.open_offer_code(p_claim_id));
end $$;
revoke all on function public.guardian_claim_code(uuid) from public, anon;
grant execute on function public.guardian_claim_code(uuid) to authenticated;

create or replace function public.reissue_claim_code(p_claim_id uuid)
returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
              offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
              pet_id uuid, pet_name text, pet_photo_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_claim public.offer_claims;
  v_token uuid := gen_random_uuid();
  v_raw text;
  v_attempt integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.offer_claims c where c.id = p_claim_id and c.guardian_id = v_uid) then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  -- One at a time per claim, then token before claim, the order
  -- confirm_redemption uses. A code being redeemed right now wins.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reissue_claim_code:' || p_claim_id::text, 0));
  perform 1 from private.secure_tokens t
  where t.target_type = 'offer_claim' and t.target_id = p_claim_id and t.purpose = 'guardian_redemption'
  order by t.id for update;
  select c.* into v_claim from public.offer_claims c where c.id = p_claim_id for update;
  if v_claim.status not in ('claimed', 'reserved') or v_claim.expires_at <= now() then
    raise exception 'This claim is no longer open' using errcode = '23514', hint = 'claim_closed';
  end if;
  if private.open_offer_code(p_claim_id) is not null then
    raise exception 'This code can be opened any time, so it is not replaced' using errcode = '23514', hint = 'code_available';
  end if;

  update private.secure_tokens t set revoked_at = now()
  where t.target_type = 'offer_claim' and t.target_id = p_claim_id and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null;
  loop
    v_raw := private.d5_new_redeem_code();
    v_attempt := v_attempt + 1;
    begin
      insert into private.secure_tokens(id, purpose, token_digest, sealed_code, target_type, target_id, expires_at, created_by)
      values (v_token, 'guardian_redemption', private.d5_redeem_digest(v_raw), private.seal_offer_code(p_claim_id, v_raw),
              'offer_claim', p_claim_id, v_claim.expires_at, v_uid);
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;
  update public.offer_claims c set token_id = v_token where c.id = p_claim_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'offer_claim.code_reissued', 'offer_claim', p_claim_id, 'success',
          jsonb_build_object('offer_id', v_claim.offer_id, 'version_id', v_claim.offer_version_id));
  return query select * from private.claim_code_row(p_claim_id, v_uid, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4));
end $$;
revoke all on function public.reissue_claim_code(uuid) from public, anon;
grant execute on function public.reissue_claim_code(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 3. Claiming: GB-4's command, storing the sealed code and holding no budget
-------------------------------------------------------------------------------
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

  v_demo := private.m1_offer_demo_state(v_offer.id);
  -- Limits, under the offer row lock so simultaneous claims are counted in turn.
  -- The total limit and the pledge budget count redemptions: a claim holds neither.
  v_limit := private.ro09_limit_reached(v_offer, v_version, v_uid, v_claim_pet);
  if v_limit = 'availability' then
    raise exception 'Offer inventory is no longer available' using errcode = '23514', hint = 'availability';
  elsif v_limit = 'per_guardian' then
    raise exception 'Per-user claim limit reached' using errcode = '23514', hint = 'per_guardian';
  elsif v_limit = 'per_pet' then
    raise exception 'Per-pet claim limit reached' using errcode = '23514', hint = 'per_pet';
  elsif v_limit = 'pledge_budget' then
    raise exception 'Offer paused: this month''s shelter pledge budget is used up' using errcode = '23514', hint = 'pledge_budget';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  -- D5: a fresh short code; a digest collision with any earlier token draws again.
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

-------------------------------------------------------------------------------
-- 4. The business's claimed offers
-------------------------------------------------------------------------------
-- "Jamie R.": never a full last name, email or phone.
create function private.short_guardian_name(p_first text, p_last text, p_full text) returns text
language sql immutable set search_path = '' as $$
  -- Only the first word of the first name: people also type their full name there.
  -- When that word may be the last name, show neither.
  select case when n.first is null or n.first ~ '[@0-9]' or n.first !~ '[[:alpha:]]'
                or n.given like '%,%' or lower(n.first) = lower(btrim(p_last)) then 'Guardian'
              else n.first || coalesce(' ' || upper(substring(n.last from '[[:alpha:]]')) || '.', '') end
  from (
    select w.given, nullif(split_part(w.given, ' ', 1), '') first,
           coalesce(nullif(btrim(p_last), ''),
                    case when w.given like '% %' then regexp_replace(w.given, '^.* ', '') end,
                    case when w.full_name like '% %' then regexp_replace(w.full_name, '^.* ', '') end) last
    from (select coalesce(nullif(btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g')), ''), f.full_name) given, f.full_name
          from (select btrim(regexp_replace(coalesce(p_full, ''), '\s+', ' ', 'g')) full_name) f) w
  ) n
$$;
revoke all on function private.short_guardian_name(text, text, text) from public, anon, authenticated;

-- Newest first. For the next page pass the last row's claimed_at and claim_id.
-- redeem_code is null until the code was redeemed.
create function public.business_offer_claims(p_organization_id uuid, p_limit integer default 25,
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
  select c.id, o.id, v.title, private.short_guardian_name(g.first_name, g.last_name, g.full_name), p.name,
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
revoke all on function public.business_offer_claims(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.business_offer_claims(uuid, integer, timestamptz, uuid) to authenticated;

-- The claimed offers list can mark an offer used without the code, which stays
-- hidden until then. Only the people who see the list may do it, never the
-- counter-staff role, and the record says it came from the list.
create function public.mark_claim_redeemed(p_claim_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  t private.secure_tokens;
  c public.offer_claims;
  o public.offers;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  -- Same answer for an unknown claim and another business's.
  if not exists (
    select 1 from public.offer_claims x join public.offers y on y.id = x.offer_id
    where x.id = p_claim_id and private.can_manage_org(y.organization_id, array['owner', 'administrator', 'publisher'])
  ) then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  select tk.* into t from private.secure_tokens tk
  where tk.id = (select x.token_id from public.offer_claims x where x.id = p_claim_id) for update;
  select cl.* into c from public.offer_claims cl where cl.id = p_claim_id for update;
  select ofr.* into o from public.offers ofr where ofr.id = c.offer_id for update;
  if t.id is null or t.id is distinct from c.token_id or t.revoked_at is not null or t.used_at is not null
     or (t.expires_at is not null and t.expires_at <= now())
     or c.status not in ('claimed', 'reserved') or c.expires_at <= now() then
    raise exception 'This claim is no longer open' using errcode = '23514', hint = 'claim_closed';
  end if;
  if not exists (select 1 from public.organizations g where g.id = o.organization_id and g.status = 'active') then
    raise exception 'This business is paused on Shelter Pawtners, so this offer cannot be used right now. Do not give the reward. The business owner can contact support.'
      using errcode = 'P0001', hint = 'business_not_active';
  end if;
  perform private.assert_offer_redeemable(o);
  return private.record_redemption(v_uid, t.id, c, o, 'claimed_list', null, '{}'::jsonb);
end $$;
revoke all on function public.mark_claim_redeemed(uuid) from public, anon;
grant execute on function public.mark_claim_redeemed(uuid) to authenticated;

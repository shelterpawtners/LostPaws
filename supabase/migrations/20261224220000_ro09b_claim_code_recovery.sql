-- RO-09 part 2 (#582): lost codes, what the counter sees, and reversals.
--
--   * reissue_claim_code: a Guardian replaces the code of their own open claim.
--     The old code stops working at once. The claim, its limits, benefit,
--     evidence and expiry stay the same, so nothing is claimed twice.
--   * validate_redemption_code also returns the claimed version's terms, scope
--     and instructions. It still returns nothing about the pet or the Guardian.
--   * reverse_redemption needs a reason and records who, why and which claim.
--     The code stays used and the claim stays spent, as before.
--   * business_redemptions lists recent redemptions for those who can reverse.

-------------------------------------------------------------------------------
-- 1. A new code for an open claim
-------------------------------------------------------------------------------
create index secure_tokens_target_idx on private.secure_tokens(target_type, target_id);

create function public.reissue_claim_code(p_claim_id uuid)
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
  -- One replacement at a time per claim, then token before claim, the order
  -- confirm_redemption uses. A code being redeemed right now wins.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('reissue_claim_code:' || p_claim_id::text, 0));
  perform 1 from private.secure_tokens t
  where t.target_type = 'offer_claim' and t.target_id = p_claim_id and t.purpose = 'guardian_redemption'
  order by t.id for update;
  select c.* into v_claim from public.offer_claims c where c.id = p_claim_id for update;
  if v_claim.status not in ('claimed', 'reserved') or v_claim.expires_at <= now() then
    raise exception 'This claim is no longer open' using errcode = '23514', hint = 'claim_closed';
  end if;
  if (select count(*) from private.audit_events a
      where a.action = 'offer_claim.code_reissued' and a.target_type = 'offer_claim' and a.target_id = p_claim_id
        and a.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Too many new codes for this claim. Try again tomorrow.' using errcode = '23514', hint = 'too_many_codes';
  end if;

  update private.secure_tokens t set revoked_at = now()
  where t.target_type = 'offer_claim' and t.target_id = p_claim_id and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null;
  loop
    v_raw := private.d5_new_redeem_code();
    v_attempt := v_attempt + 1;
    begin
      insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
      values (v_token, 'guardian_redemption', private.d5_redeem_digest(v_raw), 'offer_claim', p_claim_id, v_claim.expires_at, v_uid);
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

  return query
  select c.id, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4), c.expires_at, e.tier_applied,
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         v.id, v.ends_at, v.open_ended, c.pet_id, pp.pet_name, pp.pet_photo_path
  from public.offer_claims c
  join public.offer_versions v on v.id = c.offer_version_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  left join lateral private.d5_claim_pet(c.pet_id, v_uid) pp on true
  where c.id = p_claim_id;
end $$;
revoke all on function public.reissue_claim_code(uuid) from public, anon;
grant execute on function public.reissue_claim_code(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 2. What the counter sees: D5's read plus the claimed version's own words
-------------------------------------------------------------------------------
drop function public.validate_redemption_code(text);
create function public.validate_redemption_code(p_code text)
 RETURNS TABLE(claim_id uuid, offer_title text, business_name text, expires_at timestamp with time zone, status text, tier_applied text, certified_shelter_pet boolean, benefit jsonb,
   offer_terms text, redemption_instructions text, offer_disclosure text, applicability text[],
   scope_kind text, scope_group_name text, scope_item_names text[], claimed_item_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         pr.terms, pr.redemption_instructions, pr.disclosure, pr.applicability,
         pr.scope_kind, pr.scope_group_name, pr.scope_item_names,
         (select ir.display_name from public.catalog_item_revisions ir
          where ir.item_id = e.evaluated_item_id and ir.revision = e.evaluated_item_revision)
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) pr
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  where c.id = v_claim.id;
end $function$;
revoke all on function public.validate_redemption_code(text) from public, anon;
grant execute on function public.validate_redemption_code(text) to authenticated;

-------------------------------------------------------------------------------
-- 3. Reversal
-------------------------------------------------------------------------------
create or replace function public.reverse_redemption(p_redemption_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(trim(p_reason), '');
  r public.redemptions;
begin
  select * into r from public.redemptions where id = p_redemption_id for update;
  if v_uid is null or r.id is null
     or not private.can_manage_org(r.partner_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if r.status <> 'confirmed' then
    raise exception 'Only confirmed redemptions can be reversed' using hint = 'not_confirmed';
  end if;
  if v_reason is null or length(v_reason) not between 3 and 300 then
    raise exception 'Give a reason of 3 to 300 characters' using errcode = '22023', hint = 'reason_required';
  end if;
  update public.redemptions set status = 'reversed' where id = r.id;
  insert into public.redemption_events(redemption_id, event_type, actor_id, reason) values (r.id, 'reversed', v_uid, v_reason);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'redemption.reverse', 'redemption', r.id, 'success',
          jsonb_build_object('organization_id', r.partner_organization_id, 'claim_id', r.claim_id, 'offer_id', r.offer_id));
end $$;
revoke all on function public.reverse_redemption(uuid, text) from public, anon;
grant execute on function public.reverse_redemption(uuid, text) to authenticated;

-- Newest first, for the businesses where the caller may reverse. No Guardian or
-- pet is named.
create function public.business_redemptions(p_limit integer default 20)
returns table(redemption_id uuid, confirmed_at timestamptz, status text, business_name text, offer_title text,
              tier_applied text, benefit jsonb, confirmed_by_name text, reversed_at timestamptz, reversal_reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Limit must be between 1 and 100' using errcode = '22023';
  end if;
  return query
  select r.id, r.confirmed_at, r.status, g.public_name, v.title, e.tier_applied,
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         nullif(trim(p.full_name), ''), ev.created_at, ev.reason
  from public.organization_memberships m
  join public.redemptions r on r.partner_organization_id = m.organization_id
  join public.organizations g on g.id = r.partner_organization_id
  join public.offer_versions v on v.id = r.offer_version_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = r.claim_id
  left join public.profiles p on p.id = r.confirmed_by
  left join lateral (select x.created_at, x.reason from public.redemption_events x
                     where x.redemption_id = r.id and x.event_type = 'reversed' order by x.id desc limit 1) ev on true
  where m.user_id = (select auth.uid()) and m.status = 'active' and r.status in ('confirmed', 'reversed')
    and private.can_manage_org(r.partner_organization_id, array['owner', 'administrator', 'publisher'])
  order by r.confirmed_at desc nulls last, r.id
  limit p_limit;
end $$;
revoke all on function public.business_redemptions(integer) from public, anon;
grant execute on function public.business_redemptions(integer) to authenticated;

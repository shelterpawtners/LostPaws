-- #607, owner rules of 2026-12-30 (D-059 rows 10 and 20).
--
--   * A total limit counts redemptions, not claims. A claim reserves nothing:
--     first come, first served. When every use is gone, new claims stop and an
--     open code is refused at the counter before anything is given.
--   * Per-Guardian and per-pet limits count uses plus codes that are still open.
--     An expired, cancelled or reversed one gives the allowance back.
--   * business_offer_counts gives a business claimed, redeemed and left.
--   * A business can reverse a redemption for 30 days (was: through the 5th of
--     the next month). The monthly report still closes on the 5th, so a later
--     reversal is a correction, and any pledge a credit, in the month it is made.
--
-- Nothing is rewritten. Signatures stay the same.

-------------------------------------------------------------------------------
-- 1. Limits
-------------------------------------------------------------------------------
create index redemptions_offer_status_idx on public.redemptions(offer_id, status);

-- What is left of a limited offer, or null when it has no total limit. A
-- disputed redemption still counts as used; a reversed one does not.
create or replace function private.ro09_remaining(p_offer_id uuid, p_availability_limit integer) returns integer
language sql stable set search_path = '' as $$
  select case when p_availability_limit is not null then greatest(0, p_availability_limit - (
    select count(*) from public.redemptions r
    where r.offer_id = p_offer_id and r.status in ('confirmed', 'disputed')))::integer end
$$;
revoke all on function private.ro09_remaining(uuid, integer) from public, anon, authenticated;

-- Does this claim use up an allowance? Yes while its code can still be used, and
-- for good once it was redeemed and not reversed.
create function private.claim_uses_allowance(p_claim public.offer_claims) returns boolean
language sql stable set search_path = '' as $$
  select case
    when p_claim.status in ('claimed', 'reserved') then coalesce(p_claim.expires_at, 'infinity') > now()
    when p_claim.status = 'utilized' then not exists (
      select 1 from public.redemptions r where r.claim_id = p_claim.id and r.status = 'reversed')
    else false
  end
$$;
revoke all on function private.claim_uses_allowance(public.offer_claims) from public, anon, authenticated;

-- The limit that refuses a new claim: availability | per_guardian | per_pet |
-- pledge_budget | null. Shared by claim and preview.
create or replace function private.ro09_limit_reached(p_offer public.offers, p_version public.offer_versions,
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
       where c.offer_id = p_offer.id and c.guardian_id = p_guardian_id
         and private.claim_uses_allowance(c)) >= v_account_limit then
    return 'per_guardian';
  end if;
  if p_offer.market_side = 'pets' and p_pet_id is not null and p_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_id = p_offer.id and c.pet_id = p_pet_id
         and private.claim_uses_allowance(c)) >= p_version.per_pet_limit then
    return 'per_pet';
  end if;
  if private.giveback_budget_short(p_offer) then
    return 'pledge_budget';
  end if;
  return null;
end $$;
revoke all on function private.ro09_limit_reached(public.offers, public.offer_versions, uuid, uuid) from public, anon, authenticated;

-- Stops a code at the counter when nothing is left for it. The messages are
-- shown to the staff member as they are.
create function private.assert_offer_redeemable(p_offer public.offers) returns void
language plpgsql stable set search_path = '' as $$
begin
  if private.ro09_remaining(p_offer.id,
       (select v.availability_limit from public.offer_versions v where v.id = p_offer.current_version_id)) = 0 then
    raise exception 'Every use of this offer is gone, so this code cannot be used. Do not give the reward.'
      using errcode = '23514', hint = 'availability';
  end if;
  if private.giveback_budget_short(p_offer) then
    raise exception 'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.'
      using errcode = '23514', hint = 'pledge_budget';
  end if;
end $$;
revoke all on function private.assert_offer_redeemable(public.offers) from public, anon, authenticated;

-- RO-09b's read plus the check above.
create or replace function public.validate_redemption_code(p_code text)
returns table(claim_id uuid, offer_title text, business_name text, expires_at timestamptz, status text,
              tier_applied text, certified_shelter_pet boolean, benefit jsonb,
              offer_terms text, redemption_instructions text, offer_disclosure text, applicability text[],
              scope_kind text, scope_group_name text, scope_item_names text[], claimed_item_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_businesses uuid[];
  v_token uuid;
  v_claim public.offer_claims;
  v_offer public.offers;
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
  select o.* into v_offer from public.offers o where o.id = v_claim.offer_id;
  perform private.assert_offer_redeemable(v_offer);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'redemption.code_checked', 'offer_claim', v_claim.id, 'success',
          jsonb_build_object('organization_id', v_offer.organization_id, 'format', private.d5_code_format(p_code)));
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
end $$;
revoke all on function public.validate_redemption_code(text) from public, anon;
grant execute on function public.validate_redemption_code(text) to authenticated;

-- D5's command, with the offer row locked and the same check under the locks.
-- Records a use of a claim. The caller has checked who may do it and holds the
-- locks on the code, the claim and the offer, taken in that order.
create function private.record_redemption(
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
revoke all on function private.record_redemption(uuid, uuid, public.offer_claims, public.offers, text, uuid, jsonb) from public, anon, authenticated;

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
    select ofr.* into o from public.offers ofr where ofr.id = c.offer_id for update;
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
  -- First come, first served: redemptions of one offer wait for each other on
  -- the offer row, so two counters can never both take the last use.
  perform private.assert_offer_redeemable(o);
  return private.record_redemption(v_uid, t.id, c, o, 'opaque_code', p_location_id, p_attribution);
end $$;
revoke all on function public.confirm_redemption(text, uuid, jsonb) from public, anon;
grant execute on function public.confirm_redemption(text, uuid, jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 2. What the business sees
-------------------------------------------------------------------------------
-- claimed_count: every code given out. redeemed_count: used and not reversed.
-- remaining_count: null without a total limit.
create function public.business_offer_counts(p_organization_id uuid)
returns table(offer_id uuid, claimed_count integer, redeemed_count integer, remaining_count integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher', 'member']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
  select o.id,
    (select count(*) from public.offer_claims c where c.offer_id = o.id and c.status <> 'cancelled')::integer,
    (select count(*) from public.redemptions r where r.offer_id = o.id and r.status in ('confirmed', 'disputed'))::integer,
    private.ro09_remaining(o.id, v.availability_limit)
  from public.offers o
  left join public.offer_versions v on v.id = o.current_version_id
  where o.organization_id = p_organization_id
  order by o.id;
end $$;
revoke all on function public.business_offer_counts(uuid) from public, anon;
grant execute on function public.business_offer_counts(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 3. Reversal: 30 days. The month still closes on the 5th.
-------------------------------------------------------------------------------
-- The first instant at which a business can no longer reverse: midnight in
-- Detroit after the 30th day that follows the day of the redemption.
create or replace function private.redemption_reversal_deadline(p_confirmed_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('day', p_confirmed_at at time zone 'America/Detroit') + interval '31 days') at time zone 'America/Detroit'
$$;
revoke all on function private.redemption_reversal_deadline(timestamptz) from public, anon, authenticated;

-- The instant a month's report closes: midnight in Detroit after the 5th of the
-- next month. A reversal after it is a correction in the month it is made.
create function private.redemption_month_close(p_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('month', p_at at time zone 'America/Detroit') + interval '1 month 5 days') at time zone 'America/Detroit'
$$;
revoke all on function private.redemption_month_close(timestamptz) from public, anon, authenticated;
drop function private.redemption_reversal_day();

-- MR-1's report. Only the name of the month's closing rule changed.
create or replace function public.monthly_redemption_report(p_month date, p_all_shops boolean default false)
returns table(organization_id uuid, business_name text, month date, confirmed_count integer, reversed_count integer,
              correction_count integer, net_count integer, closes_on date, is_closed boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_month date := date_trunc('month', p_month::timestamp)::date;
  v_from timestamptz := v_month::timestamp at time zone 'America/Detroit';
  v_to timestamptz := (v_month::timestamp + interval '1 month') at time zone 'America/Detroit';
  v_deadline timestamptz := private.redemption_month_close(v_from);
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_month is null then
    raise exception 'Choose a month' using errcode = '22023';
  end if;
  if coalesce(p_all_shops, false) and not private.is_platform_admin() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return query
  with shops as (
    select g.id, g.public_name from public.organizations g
    where not g.is_demo and (coalesce(p_all_shops, false) or exists (
      select 1 from public.organization_memberships m
      where m.organization_id = g.id and m.user_id = (select auth.uid()) and m.status = 'active'
        and m.role in ('owner', 'administrator', 'publisher')))
  ), facts as (
    select r.partner_organization_id org_id, r.confirmed_at, r.status,
           -- A reversal without its event is counted against its own month.
           case when r.status = 'reversed' then coalesce(ev.reversed_at, r.confirmed_at) end reversed_at,
           private.redemption_month_close(r.confirmed_at) deadline
    from public.redemptions r
    join shops s on s.id = r.partner_organization_id
    left join lateral (select max(x.created_at) reversed_at from public.redemption_events x
                       where x.redemption_id = r.id and x.event_type = 'reversed') ev on true
    where not r.is_demo and r.status in ('confirmed', 'reversed') and r.confirmed_at < v_to
      and (r.confirmed_at >= v_from or r.status = 'reversed')
  ), counts as (
    select f.org_id,
      count(*) filter (where f.confirmed_at >= v_from)::integer confirmed,
      count(*) filter (where f.confirmed_at >= v_from and f.reversed_at < f.deadline)::integer reversed,
      count(*) filter (where f.confirmed_at < v_from and f.reversed_at >= f.deadline
                         and f.reversed_at >= v_from and f.reversed_at < v_to)::integer corrected
    from facts f group by f.org_id
  )
  select s.id, s.public_name, v_month, coalesce(c.confirmed, 0), coalesce(c.reversed, 0), coalesce(c.corrected, 0),
         coalesce(c.confirmed - c.reversed - c.corrected, 0),
         (v_deadline at time zone 'America/Detroit')::date - 1, now() >= v_deadline
  from shops s left join counts c on c.org_id = s.id
  where not coalesce(p_all_shops, false) or c.confirmed > 0 or c.corrected > 0
  order by s.public_name, s.id;
end $$;
revoke all on function public.monthly_redemption_report(date, boolean) from public, anon;
grant execute on function public.monthly_redemption_report(date, boolean) to authenticated;

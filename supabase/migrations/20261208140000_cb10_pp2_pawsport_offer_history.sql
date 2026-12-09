-- R5 CB10 (#442), contract docs/data/PAWSPORT-HISTORY-PP-2.md (approved on
-- #398 with P-PP2-1 = own claims only): PawsPort offer history ("stamps").
--
-- No new table and nothing is written. Two reads over existing facts:
--
--   pawsport_offer_history  the caller's own claims, newest first, keyset
--                           paged, each rendered as claimed by
--                           offer_claim_details (same function, so the
--                           as-claimed fields cannot diverge), plus
--                           attribution, display state, redemption date,
--                           availability and the business logo.
--   pawsport_offer_summary  counts only. No money: OD-003 (verified savings)
--                           is open, so no amounts or totals are returned.
--
-- Privacy: rows come only from claims the caller made (offer_claim_details
-- filters on auth.uid()). Co-Guardians and later Guardians of the same pet see
-- nothing of each other's claims; a former Guardian keeps their history with
-- the pet name and photo removed (D7 rule). Businesses, shelters and
-- administrators get no rows. Redemption codes and amounts are never read.

-------------------------------------------------------------------------------
-- 1. Shared per-claim facts for the caller (history and summary agree)
-------------------------------------------------------------------------------
-- display_state, in order of precedence:
--   redeemed   the latest redemption is confirmed (or the claim is utilized)
--   reversed   the latest redemption was reversed
--   disputed   the latest redemption is disputed
--   cancelled  the claim was cancelled
--   expired    the claim expired or was a no-show, or it is still open but
--              past available_until
--   claimed    open and usable
create function private.pp2_claim_facts()
returns table(claim_id uuid, claimed_at timestamptz, pet_id uuid, attribution text, display_state text,
              redeemed_at timestamptz, available_until timestamptz, business_logo_path text)
language sql stable set search_path = '' as $$
  select c.id, c.claimed_at, c.pet_id,
         case when o.market_side = 'pets' and c.pet_id is not null then 'pet' else 'household' end,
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
         case when r.status = 'confirmed' then r.confirmed_at end,
         least(c.expires_at, v.ends_at),
         private.public_business_logo_path(org.id, org.logo_path)
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  left join public.organizations org on org.id = o.organization_id
  left join lateral (
    select x.status, x.confirmed_at from public.redemptions x
    where x.claim_id = c.id
    order by x.created_at desc, x.id desc
    limit 1
  ) r on true
  where c.guardian_id = (select auth.uid())
$$;
revoke all on function private.pp2_claim_facts() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. History
-------------------------------------------------------------------------------
-- Keyset paging: pass the last row's claimed_at as p_before and its claim_id
-- as p_before_claim_id. Order is claimed_at desc, claim_id asc (the
-- offer_claim_details order). p_before alone returns rows strictly older.
create function public.pawsport_offer_history(
  p_pet_id uuid default null,
  p_attribution text default null,
  p_before timestamptz default null,
  p_limit integer default 25,
  p_before_claim_id uuid default null
)
returns table(claim_id uuid, status text, claimed_at timestamptz, expires_at timestamptz,
              offer_id uuid, offer_version_id uuid, version_number integer, offer_published_at timestamptz,
              offer_title text, offer_summary text, offer_details text, offer_terms text, offer_disclosure text,
              business_name text, redemption_instructions text, applicability text[],
              offer_starts_at timestamptz, offer_ends_at timestamptz, offer_open_ended boolean,
              scope_kind text, scope_group_name text, scope_item_names text[], claimed_item_name text,
              tier_applied text, benefit jsonb, pet_id uuid, pet_name text, pet_photo_path text,
              attribution text, display_state text, redeemed_at timestamptz, available_until timestamptz,
              business_logo_path text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see your PawsPort history' using errcode = '42501';
  end if;
  if p_attribution is not null and p_attribution not in ('pet', 'household') then
    raise exception 'Attribution must be pet or household' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Limit must be between 1 and 100' using errcode = '22023';
  end if;
  if p_before_claim_id is not null and p_before is null then
    raise exception 'p_before_claim_id needs p_before' using errcode = '22023';
  end if;

  return query
  select d.claim_id, d.status, d.claimed_at, d.expires_at,
         d.offer_id, d.offer_version_id, d.version_number, d.offer_published_at,
         d.offer_title, d.offer_summary, d.offer_details, d.offer_terms, d.offer_disclosure,
         d.business_name, d.redemption_instructions, d.applicability,
         d.offer_starts_at, d.offer_ends_at, d.offer_open_ended,
         d.scope_kind, d.scope_group_name, d.scope_item_names, d.claimed_item_name,
         d.tier_applied, d.benefit, d.pet_id, d.pet_name, d.pet_photo_path,
         f.attribution, f.display_state, f.redeemed_at, f.available_until, f.business_logo_path
  from public.offer_claim_details() d
  join private.pp2_claim_facts() f on f.claim_id = d.claim_id
  where (p_pet_id is null or d.pet_id = p_pet_id)
    and (p_attribution is null or f.attribution = p_attribution)
    and (p_before is null
         or d.claimed_at < p_before
         or (p_before_claim_id is not null and d.claimed_at = p_before and d.claim_id > p_before_claim_id))
  order by d.claimed_at desc, d.claim_id
  limit p_limit;
end $$;
revoke all on function public.pawsport_offer_history(uuid, text, timestamptz, integer, uuid) from public, anon;
grant execute on function public.pawsport_offer_history(uuid, text, timestamptz, integer, uuid) to authenticated;

-------------------------------------------------------------------------------
-- 3. Summary (counts only)
-------------------------------------------------------------------------------
create function public.pawsport_offer_summary(p_pet_id uuid default null)
returns table(open_claims integer, redeemed integer, expired integer, household_redeemed integer, pet_redeemed integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in to see your PawsPort history' using errcode = '42501';
  end if;

  return query
  select count(*) filter (where f.display_state = 'claimed')::integer,
         count(*) filter (where f.display_state = 'redeemed')::integer,
         count(*) filter (where f.display_state = 'expired')::integer,
         count(*) filter (where f.display_state = 'redeemed' and f.attribution = 'household')::integer,
         count(*) filter (where f.display_state = 'redeemed' and f.attribution = 'pet')::integer
  from private.pp2_claim_facts() f
  where p_pet_id is null or f.pet_id = p_pet_id;
end $$;
revoke all on function public.pawsport_offer_summary(uuid) from public, anon;
grant execute on function public.pawsport_offer_summary(uuid) to authenticated;

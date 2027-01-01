-- #607: the business's claims list says whether each claim got the certified
-- benefit (: businesses see "certified: yes" and the tier). Same function
-- as 20270101200000 with one column added at the end; access rules unchanged.
drop function public.business_offer_claims(uuid, integer, timestamptz, uuid);
create function public.business_offer_claims(p_organization_id uuid, p_limit integer default 25,
                                             p_before timestamptz default null, p_before_claim_id uuid default null)
returns table(claim_id uuid, offer_id uuid, offer_title text, guardian_name text, pet_name text,
              claimed_at timestamptz, expires_at timestamptz, display_state text, redeemed_at timestamptz,
              redeem_code text, certified boolean)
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
         case when r.id is not null then private.open_offer_code(c.id) end,
         exists (select 1 from public.offer_claim_evidence_snapshots e
                 where e.claim_id = c.id and e.tier_applied = 'certified')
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
revoke all on function public.business_offer_claims(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.business_offer_claims(uuid, integer, timestamptz, uuid) to authenticated;

-- Owner decision 2026-12-31 (#607): a listed claim is marked used only with the
-- customer's code, so the no-code path goes. Past redemptions keep
-- verification_method 'claimed_list'.
drop function public.mark_claim_redeemed(uuid);

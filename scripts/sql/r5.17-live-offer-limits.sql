-- R5.17 pre-release check (#582, #607). One read-only SELECT: it changes nothing.
-- It works before and after the R5.17 migrations. Running it against production
-- reads production, so it needs the owner's approval.
--
-- From R5.17 on, limits count every claim on the offer across all its versions.
-- finding:
--   total_reached  past claims already reach the total: no new claims after release
--   no_limits      no total, per-Guardian or per-pet limit: claims are unlimited
-- No rows means nothing to follow up. Demo offers are left out.
with live as (
  select o.id as offer_id, g.public_name as business, v.title, o.market_side,
         v.version_number, v.availability_limit, v.per_user_limit, v.per_pet_limit
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  where private.if05_offer_open(o, v)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
), counted as (
  select l.*,
         (select count(*) from public.offer_claims c
          where c.offer_id = l.offer_id
            and c.status in ('claimed', 'reserved', 'utilized')) as claims_counted
  from live l
)
select case when availability_limit is not null then 'total_reached' else 'no_limits' end as finding,
       business, title, market_side, version_number,
       availability_limit as total_limit, claims_counted, offer_id
from counted
where claims_counted >= availability_limit
   or (availability_limit is null and per_user_limit is null and per_pet_limit is null)
order by finding desc, business, title;

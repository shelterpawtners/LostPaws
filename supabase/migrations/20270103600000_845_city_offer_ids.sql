-- Site audit C6 (#845): a community page lists the live offers of businesses in
-- its city, whether or not they joined a program.
--
-- Returns offer ids only, always a subset of what public_structured_offers()
-- already shows the Marketplace. A business counts as local only through an
-- address it confirmed for Guardians to see (SA-1), so an unconfirmed or home
-- address never places it in a city.
--
-- Rollback: drop function public.public_city_offer_ids(text, text).

create function public.public_city_offer_ids(p_city text, p_state text)
returns table(offer_id uuid)
language sql stable security definer set search_path = '' as $$
  select o.offer_id
  from public.public_structured_offers() o
  where exists (
    select 1
    from public.organization_locations l
    where l.organization_id = o.organization_id
      and l.address_confirmed_at is not null
      and not l.is_demo
      and lower(btrim(l.city)) = lower(btrim(p_city))
      and upper(btrim(l.state_province)) = upper(btrim(p_state))
  )
$$;
revoke all on function public.public_city_offer_ids(text, text) from public;
grant execute on function public.public_city_offer_ids(text, text) to anon, authenticated;

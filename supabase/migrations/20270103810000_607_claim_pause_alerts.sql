-- #607, owner rules of 2026-12-30 (D-059 rows 9 and 16), in the app only.
--
-- A Guardian sees which of their open codes cannot be used right now, and why.
-- It is read from the current state, so it clears by itself when the business is
-- back or the month changes. Nothing is stored and nothing is sent. The
-- administrator's written reason stays with the business.
--
-- reason: business_paused | pledge_budget. works_again_on is set only when the
-- next month starts before the code expires.
create function public.my_paused_claims()
returns table(claim_id uuid, offer_title text, business_name text, pet_name text, reason text,
              works_again_on date, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_next timestamptz := (date_trunc('month', now() at time zone 'America/Detroit') + interval '1 month') at time zone 'America/Detroit';
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  return query
  select c.id, v.title, g.public_name, p.name, w.reason,
         case when w.reason = 'pledge_budget' and v_next < coalesce(c.expires_at, 'infinity')
              then (v_next at time zone 'America/Detroit')::date end,
         c.expires_at
  from public.offer_claims c
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.organizations g on g.id = o.organization_id
  left join public.pets p on p.id = c.pet_id
  cross join lateral (select case when g.status <> 'active' then 'business_paused'
                                  when private.giveback_budget_short(o) then 'pledge_budget' end reason) w
  where c.guardian_id = v_uid and c.status in ('claimed', 'reserved') and coalesce(c.expires_at, 'infinity') > now()
    and w.reason is not null
  order by c.expires_at, c.id
  limit 50;
end $$;
revoke all on function public.my_paused_claims() from public, anon;
grant execute on function public.my_paused_claims() to authenticated;

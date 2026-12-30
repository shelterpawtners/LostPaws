-- MR-1 (#607): monthly redemption counts for the in-store pilot.
--
--   * monthly_redemption_report: confirmed, reversed and net redemptions per shop
--     and America/Detroit calendar month. Demo rows are left out and no Guardian
--     or pet is named. It does not depend on give-back pledges or their flag.
--   * A shop can reverse a redemption through the 5th of the next month (Detroit
--     time). After that only a platform administrator can, with a reason. The day
--     is an assumption recorded on #355; private.redemption_reversal_day holds it.
--   * A month therefore stops changing once its cutoff passes. A later
--     administrator reversal counts as a correction in the month it is made, so
--     every reversal is counted exactly once and a sent statement stays true.
--   * admin_month_redemptions lists one shop's month so an administrator can find
--     the redemption to correct.
--   * business_redemptions adds can_reverse and reversible_through, both last.

-------------------------------------------------------------------------------
-- 1. The cutoff
-------------------------------------------------------------------------------
create function private.redemption_reversal_day() returns integer
language sql immutable set search_path = '' as $$ select 5 $$;
revoke all on function private.redemption_reversal_day() from public, anon, authenticated;

-- The first instant at which a shop can no longer reverse: midnight in Detroit
-- after the cutoff day of the month that follows the confirmation.
create function private.redemption_reversal_deadline(p_confirmed_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('month', p_confirmed_at at time zone 'America/Detroit') + interval '1 month'
          + make_interval(days => private.redemption_reversal_day())) at time zone 'America/Detroit'
$$;
revoke all on function private.redemption_reversal_deadline(timestamptz) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Reversal: RO-09b's command plus the cutoff
-------------------------------------------------------------------------------
create or replace function public.reverse_redemption(p_redemption_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(trim(p_reason), '');
  r public.redemptions;
  v_late boolean;
begin
  select * into r from public.redemptions where id = p_redemption_id for update;
  if v_uid is null or r.id is null
     or not private.can_manage_org(r.partner_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if r.status <> 'confirmed' then
    raise exception 'Only confirmed redemptions can be reversed' using hint = 'not_confirmed';
  end if;
  v_late := now() >= private.redemption_reversal_deadline(coalesce(r.confirmed_at, r.created_at));
  if v_late and not private.is_platform_admin() then
    raise exception 'The time to reverse this redemption has passed' using errcode = '23514', hint = 'reversal_closed';
  end if;
  if v_reason is null or length(v_reason) not between 3 and 300 then
    raise exception 'Give a reason of 3 to 300 characters' using errcode = '22023', hint = 'reason_required';
  end if;
  update public.redemptions set status = 'reversed' where id = r.id;
  insert into public.redemption_events(redemption_id, event_type, actor_id, reason) values (r.id, 'reversed', v_uid, v_reason);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'redemption.reverse', 'redemption', r.id, 'success',
          jsonb_build_object('organization_id', r.partner_organization_id, 'claim_id', r.claim_id, 'offer_id', r.offer_id,
                             'after_cutoff', v_late));
end $$;
revoke all on function public.reverse_redemption(uuid, text) from public, anon;
grant execute on function public.reverse_redemption(uuid, text) to authenticated;

drop function public.business_redemptions(integer);
create function public.business_redemptions(p_limit integer default 20)
returns table(redemption_id uuid, confirmed_at timestamptz, status text, business_name text, offer_title text,
              tier_applied text, benefit jsonb, confirmed_by_name text, reversed_at timestamptz, reversal_reason text,
              can_reverse boolean, reversible_through date)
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
         nullif(trim(p.full_name), ''), ev.created_at, ev.reason,
         r.status = 'confirmed' and (now() < d.deadline or private.is_platform_admin()),
         (d.deadline at time zone 'America/Detroit')::date - 1
  from public.organization_memberships m
  join public.redemptions r on r.partner_organization_id = m.organization_id
  join public.organizations g on g.id = r.partner_organization_id
  join public.offer_versions v on v.id = r.offer_version_id
  cross join lateral (select private.redemption_reversal_deadline(coalesce(r.confirmed_at, r.created_at)) deadline) d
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

-------------------------------------------------------------------------------
-- 3. The monthly report
-------------------------------------------------------------------------------
-- confirmed_count   redemptions confirmed in the month
-- reversed_count    of those, reversed before the month's cutoff
-- correction_count  redemptions of earlier months reversed in this month, after
--                   their own month had closed
-- net_count         confirmed - reversed - correction; can be negative
-- closes_on         the last day a shop can still change the month
--
-- By default a shop's owner, administrator or publisher sees only their own
-- shops, with a zero row when nothing happened. p_all_shops is for platform
-- administrators and lists every shop that had activity.
create function public.monthly_redemption_report(p_month date, p_all_shops boolean default false)
returns table(organization_id uuid, business_name text, month date, confirmed_count integer, reversed_count integer,
              correction_count integer, net_count integer, closes_on date, is_closed boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_month date := date_trunc('month', p_month::timestamp)::date;
  v_from timestamptz := v_month::timestamp at time zone 'America/Detroit';
  v_to timestamptz := (v_month::timestamp + interval '1 month') at time zone 'America/Detroit';
  v_deadline timestamptz := private.redemption_reversal_deadline(v_from);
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
           private.redemption_reversal_deadline(r.confirmed_at) deadline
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

-- One shop's redemptions confirmed in one Detroit month, for corrections. No
-- Guardian or pet is named.
create function public.admin_month_redemptions(p_organization_id uuid, p_month date)
returns table(redemption_id uuid, confirmed_at timestamptz, status text, offer_title text,
              reversed_at timestamptz, reversal_reason text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_month timestamp := date_trunc('month', p_month::timestamp);
begin
  if not private.is_platform_admin() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return query
  select r.id, r.confirmed_at, r.status, v.title, ev.created_at, ev.reason
  from public.redemptions r
  join public.offer_versions v on v.id = r.offer_version_id
  left join lateral (select x.created_at, x.reason from public.redemption_events x
                     where x.redemption_id = r.id and x.event_type = 'reversed' order by x.id desc limit 1) ev on true
  where r.partner_organization_id = p_organization_id and not r.is_demo and r.status in ('confirmed', 'reversed')
    and r.confirmed_at >= v_month at time zone 'America/Detroit'
    and r.confirmed_at < (v_month + interval '1 month') at time zone 'America/Detroit'
  order by r.confirmed_at, r.id;
end $$;
revoke all on function public.admin_month_redemptions(uuid, date) from public, anon;
grant execute on function public.admin_month_redemptions(uuid, date) to authenticated;

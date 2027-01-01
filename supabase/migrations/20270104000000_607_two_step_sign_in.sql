-- #607: two-step sign-in for administrators, shelter staff and business staff.
-- Once a person has set up an authenticator app, the staff helpers below accept
-- only a session that has also passed the code (assurance level aal2). People
-- without an authenticator see no change, so nobody is locked out by this file.

create function private.session_strong_enough()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt())->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f
                     where f.user_id = (select auth.uid()) and f.status = 'verified')
$$;
revoke all on function private.session_strong_enough() from public, anon;
grant execute on function private.session_strong_enough() to authenticated, service_role;
comment on function private.session_strong_enough() is
  '#607: false only when the caller has an authenticator app and this session has not passed its code.';

create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role_code='platform_admin' and revoked_at is null)
     and private.session_strong_enough()
$$;

create or replace function private.can_manage_org(org uuid, allowed_roles text[] default array['owner', 'administrator'])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or (exists(select 1 from public.organization_memberships
    where organization_id=org and user_id=(select auth.uid()) and status='active' and role=any(allowed_roles))
    and private.session_strong_enough())
$$;

create or replace function private.is_org_member(org uuid, roles text[] default array['administrator', 'publisher', 'member'])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.organization_memberships where organization_id=org and user_id=(select auth.uid()) and status='active' and role=any(roles))
     and private.session_strong_enough()
$$;

create or replace function private.sp1_manages_listing(p_listing_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = private.sp1_page_org(p_listing_id)
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.role in ('owner', 'administrator', 'publisher'))
     and private.session_strong_enough()
$$;

-- Same function, with the session check beside the membership check.
create or replace function public.monthly_redemption_report(p_month date, p_all_shops boolean DEFAULT false)
 RETURNS TABLE(organization_id uuid, business_name text, month date, confirmed_count integer, reversed_count integer, correction_count integer, net_count integer, closes_on date, is_closed boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        and (select private.session_strong_enough())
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
end $function$
;

-- Same function, with the session check beside the owner check.
create or replace function public.accept_business_terms(p_organization_id uuid, p_terms_version text, p_accepted boolean)
 RETURNS TABLE(organization_status text, accepted_version text, accepted_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
  v_from text;
  v_to public.record_status;
  v_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_org from public.organizations o where o.id = p_organization_id for update;
  if v_org.id is null or not exists (
       select 1 from public.organization_memberships m where m.organization_id = v_org.id
         and m.user_id = v_uid and m.role = 'owner' and m.status = 'active')
     or not private.session_strong_enough() then
    raise exception 'Only an owner can accept the terms for this business' using errcode = '42501';
  end if;
  if not private.ba1_is_business(v_org) then
    raise exception 'These terms are for businesses' using errcode = '22023';
  end if;
  if p_accepted is distinct from true then
    raise exception 'Tick the box to accept the terms' using errcode = '22023', hint = 'acceptance_required';
  end if;
  if v_org.status not in ('draft', 'submitted', 'active') then
    raise exception 'This business is %. Contact Shelter Pawtners support.', v_org.status
      using errcode = '23514', hint = 'organization_not_open';
  end if;
  -- Serializes with a change of the published version.
  perform 1 from private.business_terms_versions t
  where t.version = p_terms_version and t.status = 'published' for share;
  if not found then
    raise exception 'These terms are not open for acceptance. Reload the page to see the current version.'
      using errcode = '23514', hint = 'terms_not_published';
  end if;

  insert into private.organization_terms_acceptances(organization_id, terms_version, accepted_by)
  values (v_org.id, p_terms_version, v_uid)
  on conflict (organization_id, terms_version) do nothing;
  select a.accepted_at into v_at from private.organization_terms_acceptances a
  where a.organization_id = v_org.id and a.terms_version = p_terms_version;

  v_from := v_org.status::text;
  v_to := v_org.status;
  if v_org.status <> 'active' then
    -- When the person accepting, the creator or any owner has another business
    -- that was suspended or rejected, the platform decides instead.
    v_to := case when exists (
      select 1
      from (select v_uid as user_id union select v_org.created_by
            union select m.user_id from public.organization_memberships m where m.organization_id = v_org.id and m.role = 'owner') who
      join public.organizations o on o.id <> v_org.id and o.status in ('suspended', 'rejected')
        and (o.created_by = who.user_id or exists (
          select 1 from public.organization_memberships m where m.organization_id = o.id
            and m.user_id = who.user_id and m.role = 'owner'))
      where not exists (select 1 from public.user_roles a where a.user_id = who.user_id
                          and a.role_code = 'platform_admin' and a.revoked_at is null)
    ) then 'submitted'::public.record_status else 'active'::public.record_status end;
    update public.organizations o set status = v_to where o.id = v_org.id;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization.accept_terms', 'organization', v_org.id, v_to::text,
          jsonb_build_object('terms_version', p_terms_version, 'from', v_from, 'to', v_to));
  return query select v_to::text, p_terms_version, v_at;
end $function$
;

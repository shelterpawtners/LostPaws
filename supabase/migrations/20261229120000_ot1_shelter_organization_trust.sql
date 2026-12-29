-- OT-1 organization trust fix (Dec 15 data model plan, task 1; owner approval
-- Dec 29, "#10 yes build").
--
-- The gap: org_add let any signed-in person insert an organization with any
-- status, so a self-made shelter or rescue could start 'active'. Adoption
-- activation and adopted-out sign-up codes (cl07, cl07b) only checked
-- status = 'active', so that self-made shelter could certify adoptions.
--
-- After this migration:
--   1. A shelter or rescue created by a signed-in client must start
--      unverified: not 'active', no verified_at and not demo data. Platform
--      admins, definer RPCs and migrations are unaffected (they are not
--      constrained by RLS or are exempted explicitly).
--   2. Only the platform makes a shelter or rescue live, through
--      review_shelter_registration(), which sets status 'active' and
--      verified_at together and writes an audit event. The existing L3 column
--      guard already stops members from changing status or verified_at.
--   3. Acting as a shelter for adoption activations and sign-up codes needs a
--      platform-verified shelter (verified_at set), matching the PawsPort
--      certificate rule (p1_is_issuing_shelter_member).
--   4. list_shelter_registrations() gives platform admins the review queue.
--
-- Additive for data: no existing row is changed. Partner (business)
-- self-serve creation is unchanged; whether partners also need platform
-- activation is a separate owner decision.

-- 1. New shelters and rescues start unverified --------------------------------
create policy organizations_shelter_starts_unverified on public.organizations
  as restrictive for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or not (organization_type::text in ('shelter', 'rescue')
            or coalesce(organization_type_code, '') in ('shelter', 'rescue'))
    or (status in ('draft', 'submitted') and verified_at is null and not is_demo)
  );

-- 2. Platform review queue and decision ---------------------------------------
create function public.list_shelter_registrations()
returns table(organization_id uuid, public_name text, organization_kind text, status text,
              public_email text, public_phone text, website_url text, instagram_handle text,
              created_by uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Only the platform can review shelter registrations.' using errcode = '42501';
  end if;
  return query
    select o.id, o.public_name, o.organization_type_code, o.status::text, o.public_email, o.public_phone,
           o.website_url, o.instagram_handle, o.created_by, o.created_at
    from public.organizations o
    where o.organization_type_code in ('shelter', 'rescue')
      and o.status in ('draft', 'submitted')
      and not o.is_demo
    order by o.created_at;
end $$;
revoke all on function public.list_shelter_registrations() from public, anon;
grant execute on function public.list_shelter_registrations() to authenticated;

create function public.review_shelter_registration(p_organization_id uuid, p_decision text)
returns table(organization_id uuid, status text, verified_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
begin
  if not private.is_platform_admin() then
    raise exception 'Only the platform can review shelter registrations.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject.' using errcode = '22023';
  end if;
  select * into v_org from public.organizations o where o.id = p_organization_id for update;
  if v_org.id is null then
    raise exception 'Organization not found.' using errcode = 'P0002';
  end if;
  if coalesce(v_org.organization_type_code, '') not in ('shelter', 'rescue') then
    raise exception 'Only shelters and rescues are reviewed here.' using errcode = '22023';
  end if;
  if v_org.status not in ('draft', 'submitted') then
    raise exception 'This registration is already %.', v_org.status using errcode = 'P0001';
  end if;

  update public.organizations o
  set status = case when p_decision = 'approve' then 'active'::public.record_status
                    else 'rejected'::public.record_status end,
      verified_at = case when p_decision = 'approve' then now() else null end
  where o.id = v_org.id
  returning * into v_org;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization.shelter_review', 'organizations', v_org.id, v_org.status::text,
          jsonb_build_object('decision', p_decision, 'kind', v_org.organization_type_code));

  return query select v_org.id, v_org.status::text, v_org.verified_at;
end $$;
revoke all on function public.review_shelter_registration(uuid, text) from public, anon;
grant execute on function public.review_shelter_registration(uuid, text) to authenticated;

-- 3. Shelter actions need a platform-verified shelter --------------------------
create or replace function private.cl07_is_shelter_member(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_org is not null and p_user is not null and exists (
    select 1 from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = p_org and o.status = 'active' and o.verified_at is not null
      and o.organization_type_code in ('shelter', 'rescue')
      and m.user_id = p_user and m.status = 'active')
$$;

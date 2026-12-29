-- BA-1: business approval by accepted terms, offer screening and platform
-- controls (owner direction 2026-12-29, issue 607).
--
--   1. Versioned business terms. The text shipped here is a DRAFT. A business
--      can only accept a version marked 'published', and nothing in this file
--      publishes one: that is a separate, owner-approved change.
--   2. A new business starts as 'draft'. Its owner accepting the published
--      terms makes it 'active', with who, when and which version recorded.
--   3. Public reads show active organizations only.
--   4. Publishing an offer runs deterministic screening rules. A clean offer
--      goes live at once; a flagged one is held for a platform decision.
--   5. Platform-only lists and decisions, each with a reason and audit event.
--   6. A code is redeemable only while its business is active.
--
-- Additive for data: no existing organization, offer or claim is changed.

-------------------------------------------------------------------------------
-- 1. Business terms and acceptances
-------------------------------------------------------------------------------
create table private.business_terms_versions (
  version text primary key check (version ~ '^[a-z0-9][a-z0-9.-]{2,59}$'),
  title text not null check (btrim(title) <> ''),
  body text not null check (btrim(body) <> ''),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'draft') = (published_at is null))
);
create unique index business_terms_one_published on private.business_terms_versions(status) where status = 'published';
alter table private.business_terms_versions enable row level security;
revoke all on private.business_terms_versions from public, anon, authenticated;

-- What a business accepted must stay readable exactly as it was accepted.
create function private.ba1_guard_terms_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Published terms are kept' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.version, new.title, new.body, new.published_at)
       is distinct from (old.version, old.title, old.body, old.published_at) then
    raise exception 'Published terms cannot be edited; add a new version' using errcode = '42501';
  end if;
  if (old.status = 'published' and new.status = 'draft') or (old.status = 'retired' and new.status <> 'retired') then
    raise exception 'Terms move from draft to published to retired' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.ba1_guard_terms_version() from public, anon, authenticated;
create trigger business_terms_versions_guard before update or delete on private.business_terms_versions
  for each row execute function private.ba1_guard_terms_version();

create table private.organization_terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  terms_version text not null references private.business_terms_versions(version) on delete restrict,
  accepted_by uuid not null references auth.users(id) on delete restrict,
  accepted_at timestamptz not null default now(),
  unique (organization_id, terms_version)
);
create index organization_terms_acceptances_version_idx on private.organization_terms_acceptances(terms_version);
create index organization_terms_acceptances_user_idx on private.organization_terms_acceptances(accepted_by);
alter table private.organization_terms_acceptances enable row level security;
revoke all on private.organization_terms_acceptances from public, anon, authenticated;
create trigger organization_terms_acceptances_append_only before update or delete on private.organization_terms_acceptances
  for each row execute function private.block_all_mutation();

insert into private.business_terms_versions(version, title, body) values
('2026-12-29-draft', 'Business terms (draft)',
'DRAFT. NOT FINAL AND NOT IN EFFECT. This placeholder shows where the business terms will appear. It has not been approved and nobody can accept it.

Topics the approved terms are expected to cover:
- Who may accept for the business.
- Offers must be accurate, and the business honors the codes it issues.
- What an offer may not contain.
- How Shelter Pawtners checks, holds, pauses or removes an offer or a business.
- How either side can stop.');

create function private.ba1_is_business(p_org public.organizations) returns boolean
language sql immutable set search_path = '' as $$
  select p_org.organization_type::text in ('pet_business', 'rave_vendor')
    and coalesce(p_org.organization_type_code, '') not in ('shelter', 'rescue', 'community_program')
$$;
revoke all on function private.ba1_is_business(public.organizations) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. New businesses start inactive; accepting the terms activates them
-------------------------------------------------------------------------------
create policy organizations_start_inactive on public.organizations
  as restrictive for insert to authenticated
  with check (
    (select private.is_platform_admin())
    or (status in ('draft', 'submitted') and verified_at is null and not is_demo)
  );

CREATE OR REPLACE FUNCTION public.create_partner_organization(p_partner_kind text, p_form jsonb, p_draft_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_organization_id uuid;
  v_location jsonb;
  v_location_index integer := 0;
  v_parent_id uuid;
  v_draft public.organization_onboarding_drafts%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication is required' using errcode = '42501';
  end if;

  select *
  into v_draft
  from public.organization_onboarding_drafts
  where id = p_draft_id
  for update;

  if not found or v_draft.created_by <> (select auth.uid()) then
    raise exception 'Onboarding draft not found or not owned by caller' using errcode = '42501';
  end if;
  if v_draft.partner_kind <> p_partner_kind then
    raise exception 'Partner kind does not match onboarding draft' using errcode = '22023';
  end if;

  if v_draft.status = 'resolved_new' and v_draft.resolved_organization_id is not null then
    if coalesce(v_draft.form_data, '{}'::jsonb) = coalesce(p_form, '{}'::jsonb) then
      return v_draft.resolved_organization_id;
    end if;
    raise exception 'Onboarding draft is already resolved with a different payload' using errcode = '22023';
  end if;

  if v_draft.status <> 'editing' then
    raise exception 'Onboarding draft is not available for organization creation' using errcode = '22023';
  end if;
  if p_partner_kind not in ('petbiz', 'rave_vendor') then
    raise exception 'Unsupported partner kind' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_form->>'name', '')), '') is null then
    raise exception 'Public business name is required' using errcode = '22023';
  end if;

  v_parent_id := nullif(p_form->>'parentId', '')::uuid;
  insert into public.organizations(
    created_by, organization_type, organization_type_code, public_name,
    legal_name, website_url, public_phone, public_email, instagram_handle,
    parent_organization_id, status
  ) values (
    (select auth.uid()),
    case when p_partner_kind = 'rave_vendor' then 'rave_vendor'::public.organization_type else 'pet_business'::public.organization_type end,
    case when p_partner_kind = 'rave_vendor' then 'community_partner' else 'pet_business' end,
    trim(p_form->>'name'),
    nullif(trim(coalesce(p_form->>'legalName', '')), ''),
    nullif(trim(coalesce(p_form->>'website', '')), ''),
    nullif(trim(coalesce(p_form->>'phone', '')), ''),
    nullif(trim(coalesce(p_form->>'email', '')), ''),
    nullif(trim(coalesce(p_form->>'instagram', '')), ''),
    case when p_form->>'relationship' = 'corporate_child' then v_parent_id else null end,
    'draft'
  ) returning id into v_organization_id;

  insert into public.organization_memberships(organization_id, user_id, role)
  values (v_organization_id, (select auth.uid()), 'owner');

  for v_location in
    select value from jsonb_array_elements(
      jsonb_build_array(
        jsonb_build_object(
          'street', coalesce(p_form->>'street', ''),
          'city', coalesce(p_form->>'city', ''),
          'state', coalesce(p_form->>'state', ''),
          'postal', coalesce(p_form->>'postal', '')
        )
      ) || coalesce(p_form->'additionalLocations', '[]'::jsonb)
    )
  loop
    if nullif(trim(coalesce(v_location->>'street', '')), '') is not null
      or nullif(trim(coalesce(v_location->>'city', '')), '') is not null
      or nullif(trim(coalesce(v_location->>'state', '')), '') is not null
      or nullif(trim(coalesce(v_location->>'postal', '')), '') is not null
    then
      insert into public.organization_locations(
        organization_id, location_type, is_primary, street_address_1, city,
        state_province, postal_code, created_by
      ) values (
        v_organization_id, 'physical', v_location_index = 0,
        nullif(trim(coalesce(v_location->>'street', '')), ''),
        nullif(trim(coalesce(v_location->>'city', '')), ''),
        nullif(trim(coalesce(v_location->>'state', '')), ''),
        nullif(trim(coalesce(v_location->>'postal', '')), ''),
        (select auth.uid())
      );
      v_location_index := v_location_index + 1;
    end if;
  end loop;

  if p_form->>'relationship' = 'franchise' and v_parent_id is not null then
    insert into public.organization_relationships(
      source_organization_id, target_organization_id, relationship_type_code,
      status, created_by
    ) values (
      v_organization_id, v_parent_id, 'franchise_of', 'pending', (select auth.uid())
    );
  end if;

  update public.organization_onboarding_drafts
  set status = 'resolved_new',
      resolved_organization_id = v_organization_id,
      form_data = p_form,
      resolution_note = 'Created as a separate organization after matching review.',
      updated_at = now()
  where id = p_draft_id;

  return v_organization_id;
end;
$function$

;

create function public.business_terms_status(p_organization_id uuid)
returns table(organization_status text, terms_version text, terms_title text, terms_body text, terms_published boolean,
              can_accept boolean, accepted_version text, accepted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
begin
  if v_uid is null or not private.can_manage_org(p_organization_id, array['owner','administrator','publisher','member']) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  select o.* into v_org from public.organizations o where o.id = p_organization_id;
  if v_org.id is null or not private.ba1_is_business(v_org) then
    return;
  end if;
  return query
  select v_org.status::text, t.version, t.title, t.body, coalesce(t.status = 'published', false),
         coalesce(t.status = 'published', false) and v_org.status in ('draft', 'submitted', 'active')
           and a.terms_version is distinct from t.version
           and exists (select 1 from public.organization_memberships m where m.organization_id = v_org.id
                         and m.user_id = v_uid and m.role = 'owner' and m.status = 'active'),
         a.terms_version, a.accepted_at
  from (select 1) one
  left join lateral (select b.* from private.business_terms_versions b where b.status in ('published', 'draft')
                     order by (b.status = 'published') desc, b.created_at desc, b.version desc limit 1) t on true
  left join lateral (select x.terms_version, x.accepted_at from private.organization_terms_acceptances x
                     where x.organization_id = v_org.id order by x.accepted_at desc, x.id limit 1) a on true;
end $$;
revoke all on function public.business_terms_status(uuid) from public, anon;
grant execute on function public.business_terms_status(uuid) to authenticated;

create function public.accept_business_terms(p_organization_id uuid, p_terms_version text, p_accepted boolean)
returns table(organization_status text, accepted_version text, accepted_at timestamptz)
language plpgsql security definer set search_path = '' as $$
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
         and m.user_id = v_uid and m.role = 'owner' and m.status = 'active') then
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
end $$;
revoke all on function public.accept_business_terms(uuid, text, boolean) from public, anon;
grant execute on function public.accept_business_terms(uuid, text, boolean) to authenticated;

-- Owners are added by an owner or the platform, and a membership the platform
-- made inactive is only restored by the platform.
create table private.organization_membership_removals (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  removed_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_membership_removals_user_idx on private.organization_membership_removals(user_id);
alter table private.organization_membership_removals enable row level security;
revoke all on private.organization_membership_removals from public, anon, authenticated;

create function private.ba1_guard_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_same boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_same := old.status = 'active' and old.user_id = new.user_id and old.organization_id = new.organization_id;
  end if;
  if new.status <> 'active' then
    return new;
  end if;
  if v_uid is null or private.is_platform_admin() then
    if not v_same then
      delete from private.organization_membership_removals x
      where x.organization_id = new.organization_id and x.user_id = new.user_id;
    end if;
    return new;
  end if;
  if not v_same and exists (select 1 from private.organization_membership_removals x
                            where x.organization_id = new.organization_id and x.user_id = new.user_id) then
    raise exception 'Shelter Pawtners made this membership inactive. Contact support to restore it.'
      using errcode = '42501', hint = 'membership_removed';
  end if;
  -- The first membership of a new organization is its owner.
  if new.role = 'owner' and not (v_same and old.role = 'owner')
     and exists (select 1 from public.organization_memberships m where m.organization_id = new.organization_id)
     and not exists (select 1 from public.organization_memberships m where m.organization_id = new.organization_id
                       and m.user_id = v_uid and m.role = 'owner' and m.status = 'active') then
    raise exception 'Only an owner can add another owner' using errcode = '42501', hint = 'owner_required';
  end if;
  return new;
end $$;
revoke all on function private.ba1_guard_membership() from public, anon, authenticated;
create trigger organization_memberships_guard before insert or update on public.organization_memberships
  for each row execute function private.ba1_guard_membership();

-------------------------------------------------------------------------------
-- 3. Public reads show active organizations only
-------------------------------------------------------------------------------
-- In public because row policies for anonymous readers call it, and anonymous
-- readers have no access to organizations or to the private schema.
create function public.organization_is_public(p_organization_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations o where o.id = p_organization_id and o.status = 'active')
$$;
revoke all on function public.organization_is_public(uuid) from public;
grant execute on function public.organization_is_public(uuid) to anon, authenticated;

create function public.offer_business_is_public(p_offer_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.offers f join public.organizations o on o.id = f.organization_id
                 where f.id = p_offer_id and o.status = 'active')
$$;
revoke all on function public.offer_business_is_public(uuid) from public;
grant execute on function public.offer_business_is_public(uuid) to anon, authenticated;

alter policy profile_public_read on public.organization_partner_profiles
  using (publication_status = 'published' and public.organization_is_public(organization_id));
alter policy hours_public_read on public.organization_business_hours
  using (exists (select 1 from public.organization_partner_profiles p
                 where p.organization_id = organization_business_hours.organization_id and p.publication_status = 'published')
         and public.organization_is_public(organization_id));
alter policy socials_public_read on public.organization_social_links
  using (exists (select 1 from public.organization_partner_profiles p
                 where p.organization_id = organization_social_links.organization_id and p.publication_status = 'published')
         and public.organization_is_public(organization_id));
alter policy offer_versions_public_read on public.offer_versions
  using ((status = 'published' and public.offer_business_is_public(offer_id))
         or exists (select 1 from public.offers o where o.id = offer_versions.offer_id
                      and private.can_manage_org(o.organization_id, array['owner','administrator','publisher','member'])));
alter policy events_public_read on public.events
  using (status = 'active' and published_at is not null and (ends_at is null or ends_at > now()) and is_demo = false
         and (directory_listing_id is null or public.directory_listing_is_public(directory_listing_id))
         and (organization_id is null or public.organization_is_public(organization_id)));
alter policy events_read on public.events
  using ((status = 'active' and published_at is not null and (ends_at is null or ends_at > now()) and is_demo = false
          and (directory_listing_id is null or public.directory_listing_is_public(directory_listing_id))
          and (organization_id is null or public.organization_is_public(organization_id)))
         or (organization_id is not null and private.can_manage_org(organization_id, array['owner','administrator','publisher','member']))
         or (source_kind = 'member' and organization_id is null and created_by = (select auth.uid()))
         or (source_kind = 'public_source' and private.is_platform_admin()));

CREATE OR REPLACE FUNCTION public.public_partner_directory(p_category text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_mode text DEFAULT NULL::text, p_species text DEFAULT NULL::text)
 RETURNS TABLE(organization_id uuid, business_name text, description text, city text, state text, business_model text, participation_state text, logo_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    o.id,
    o.public_name,
    p.public_description,
    l.city,
    l.state_province,
    p.business_model,
    private.partner_participation_state(o.id),
    private.public_business_logo_path(o.id, o.logo_path)
  from public.organization_partner_profiles p
  join public.organizations o on o.id = p.organization_id
  left join public.organization_locations l on l.organization_id = o.id and l.is_primary
  where p.publication_status = 'published'
    and o.is_demo = false
    and o.status = 'active'
    and (p_state is null or lower(l.state_province) = lower(p_state))
    and (p_city is null or lower(l.city) = lower(p_city))
    and (p_mode is null or p.business_model = p_mode)
    and (p_species is null or p_species = any(p.species_served))
    and (
      p_category is null
      or exists (
        select 1
        from public.organization_categories oc
        join public.partner_categories c on c.id = oc.category_id
        where oc.organization_id = o.id
          and lower(c.label) = lower(p_category)
      )
    )
  order by o.public_name
  limit 100
$function$

;
CREATE OR REPLACE FUNCTION public.public_partner_profile(p_organization_id uuid)
 RETURNS TABLE(business_name text, description text, about text, website_url text, public_email text, public_phone text, booking_url text, order_url text, service_area text, business_model text, participation_state text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    o.public_name,
    p.public_description,
    p.public_about,
    o.website_url,
    o.public_email,
    o.public_phone,
    p.public_booking_url,
    p.public_order_url,
    p.public_service_area,
    p.business_model,
    p.participation_state
  from public.organization_partner_profiles p
  join public.organizations o on o.id = p.organization_id
  where p.organization_id = p_organization_id
    and p.publication_status = 'published'
    and o.is_demo = false
    and o.status = 'active'
$function$

;
CREATE OR REPLACE FUNCTION public.public_partner_profile_details(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'business_name', o.public_name,
    'logo_path', private.public_business_logo_path(o.id, o.logo_path),
    'description', p.public_description,
    'about', p.public_about,
    'website_url', o.website_url,
    'public_email', o.public_email,
    'public_phone', o.public_phone,
    'booking_url', p.public_booking_url,
    'order_url', p.public_order_url,
    'service_area', p.public_service_area,
    'business_model', p.business_model,
    'participation_state', private.partner_participation_state(o.id),
    'impact', private.public_partner_impact_summary(o.id),
    'social_links', coalesce((
      select jsonb_agg(jsonb_build_object('platform', s.platform, 'url', s.url, 'label', s.label))
      from public.organization_social_links s
      where s.organization_id = o.id
    ), '[]'::jsonb),
    'locations', coalesce((
      select jsonb_agg(jsonb_build_object('city', l.city, 'state', l.state_province, 'postal', l.postal_code))
      from public.organization_locations l
      where l.organization_id = o.id
    ), '[]'::jsonb),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object('day', h.day_of_week, 'opens', h.opens_at, 'closes', h.closes_at, 'closed', h.is_closed))
      from public.organization_business_hours h
      where h.organization_id = o.id
    ), '[]'::jsonb)
  )
  from public.organization_partner_profiles p
  join public.organizations o on o.id = p.organization_id
  where p.organization_id = p_organization_id
    and p.publication_status = 'published'
    and o.is_demo = false
    and o.status = 'active'
$function$

;
CREATE OR REPLACE FUNCTION public.event_participant_organizations(p_event_id uuid)
 RETURNS TABLE(organization_id uuid, public_name text, role text, website_url text, public_email text, public_phone text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select o.id, o.public_name, ep.role, o.website_url, o.public_email, o.public_phone
  from public.event_participants ep
  join public.organizations o on o.id = ep.organization_id
  join public.events e on e.id = ep.event_id
  where ep.event_id = p_event_id
    and ep.status = 'active'
    and o.status = 'active'
    and e.status = 'active'
    and e.published_at is not null
    and (e.ends_at is null or e.ends_at > now())
    and e.is_demo = false
  order by ep.role, o.public_name
$function$

;

alter policy event_participants_public_read on public.event_participants
  using (public.organization_is_public(organization_id)
         and exists (select 1 from public.events e where e.id = event_participants.event_id
                       and (e.status = 'active' and e.published_at is not null and (e.ends_at is null or e.ends_at > now()) and e.is_demo = false)));
alter policy event_participants_read on public.event_participants
  using ((public.organization_is_public(organization_id)
          and exists (select 1 from public.events e where e.id = event_participants.event_id
                        and (e.status = 'active' and e.published_at is not null and (e.ends_at is null or e.ends_at > now()) and e.is_demo = false)))
         or exists (select 1 from public.events e where e.id = event_participants.event_id
                      and ((e.organization_id is not null and private.can_manage_org(e.organization_id, array['owner','administrator','publisher','member']))
                           or (e.organization_id is null and e.created_by = (select auth.uid()))))
         or private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

-------------------------------------------------------------------------------
-- 4. Offer screening
-------------------------------------------------------------------------------
-- Patterns are Postgres regular expressions matched against lower-case text.
-- unless_pattern removes harmless phrases first. headline_only rules read the
-- title and summary; the others read every text field of the offer.
create table private.offer_screening_rules (
  code text primary key,
  message text not null,
  pattern text not null,
  unless_pattern text,
  headline_only boolean not null default false,
  is_active boolean not null default true
);
alter table private.offer_screening_rules enable row level security;
revoke all on private.offer_screening_rules from public, anon, authenticated;

insert into private.offer_screening_rules(code, message, pattern, unless_pattern, headline_only) values
('contact_link', 'Remove web links from the offer text. Use the offer link field instead.',
  'https?:|www\.|\m[a-z0-9-]+\.(com|net|org|shop|store|co|io|us|biz|info|app|link|me|ly|dev|pet|pets|vet|dog|online|site|website|xyz|club|live|cloud|page|bio|ai|gg|tv|edu|gov|ca|uk|deals|vip)\M', null, false),
('contact_email', 'Remove email addresses from the offer text.', '[^\s@]+@[^\s@]+\.[a-z]{2,}', null, false),
('contact_phone', 'Remove phone numbers from the offer text.',
  '(^|[^0-9])(\+?1[\s.-]?)?\(?[0-9]{3}\)?[\s.-]?[0-9]{3}[\s.-]?[0-9]{4}($|[^0-9])', null, false),
('contact_social', 'Remove social handles and requests to message or pay outside the offer.',
  '(^|\s)@[a-z0-9_.]{3,}|\m(dm|text|message|whatsapp) (us|me)\M|\m(venmo|cash ?app|zelle|whatsapp|telegram)\M', null, false),
('restricted_product', 'This mentions a restricted product such as alcohol, tobacco, cannabis, weapons, gambling or prescription drugs.',
  '\m(alcohol|beers?|wines?|liquor|vodka|whiske?y|cocktails?|tobacco|cigarettes?|cigars?|vap(e|es|ing)|nicotine|cannabis|marijuana|weed|thc|cbd|kratom|guns?|firearms?|ammo|ammunition|casino|gambling|betting|lottery|opioids?|steroids?|prescription (drugs?|medications?))\M',
  'root beers?|weed (control|killer)|glue guns?|water guns?', false),
('adult_content', 'This mentions adult content.', '\m(porn|xxx|escorts?|strip club|sex(ual|y)?|nudes?|erotic)\M', null, false),
('unsafe_language', 'This contains language that is not allowed in offers.',
  '\m(fuck\w*|shit\w*|bitch(es)?|asshole\w*|cunts?|nazis?|kill (your|a|the) (dog|cat|pet))\M', null, false),
('animal_sales', 'Offers cannot sell or breed live animals.',
  '\m(puppies|puppy|kittens?|dogs?|cats?) for sale\M|\m(breeders?|stud service|purebred litters?|dog ?fight\w*)\M', null, false),
('claim_partnership', 'This claims a partnership or endorsement that we need to check.',
  '\m(official (partner|sponsor|shelter)|in partnership with|partner(ed|ing) with|endorsed by|sponsored by|approved by|certified by|recommended by (vets?|veterinarians?|shelters?))\M', null, false),
('claim_donation', 'This makes a donation or charity claim that we need to check.',
  '\m(donat(e|es|ed|ing|ion|ions)|proceeds|charit(y|ies|able)|tax[ -]deductible|gives? back|fundrais\w*|nonprofit|non-profit|501\(?c)', null, false),
('claim_medical', 'This makes a health or medical claim that we need to check.',
  '\m(cures?|cured|heals?|miracle|fda|clinically proven|vet(erinarian)?[ -]approved|guaranteed results?|prevents? (disease|cancer|parvo|rabies|heartworm)|(treats?|treatment for|relieves?) (arthritis|cancer|anxiety|pain|infections?|allerg(y|ies)|seizures?|disease))\M', null, false),
('implausible_text', 'The discount in the text looks too large to be right.',
  '\m(9[1-9]|[1-9][0-9]{2,}) ?(%|percent)( off| discount)|\m(free money|risk[ -]free|unlimited free|free for life)\M', null, false);

-- The one place to add an automated reviewer later: return extra
-- 'code: message' flags for a version. It adds flags and never removes one.
create function private.offer_screening_extra_flags(p_offer_version_id uuid) returns text[]
language sql stable set search_path = '' as $$ select '{}'::text[] $$;
revoke all on function private.offer_screening_extra_flags(uuid) from public, anon, authenticated;

-- Lower-case text for matching: look-alike widths and accents are folded, and
-- characters that do not print are removed so they cannot split a word.
create function private.ba1_plain_text(p_text text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(coalesce(p_text, ''), NFKD),
    '[' || chr(173) || chr(768) || '-' || chr(879) || chr(1564) || chr(4447) || chr(4448) || chr(6068) || chr(6069)
        || chr(6155) || '-' || chr(6159) || chr(8203) || '-' || chr(8207) || chr(8234) || '-' || chr(8238)
        || chr(8288) || '-' || chr(8303) || chr(12644) || chr(65024) || '-' || chr(65039) || chr(65279) || chr(65440)
        || chr(917504) || '-' || chr(917999) || ']', '', 'g'))
$$;
revoke all on function private.ba1_plain_text(text) from public, anon, authenticated;

create function private.ba1_rule_flags(p_headline text, p_all text) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(r.code || ': ' || r.message order by r.code), '{}')
  from private.offer_screening_rules r
  cross join lateral (select case when r.headline_only then p_headline else p_all end as body) t
  where r.is_active
    and case when r.unless_pattern is null then t.body else regexp_replace(t.body, r.unless_pattern, ' ', 'g') end ~ r.pattern
$$;
revoke all on function private.ba1_rule_flags(text, text) from public, anon, authenticated;

-- Flags as 'code: message'. An empty array means the offer may go live.
create function private.screen_offer_version(p_offer_version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  p record;
  v_headline text;
  v_all text;
  v_conditions text;
  v_flags text[];
  v_free_or_buy constant text := '(with|when|if|after|minimum|min\.?|must|requires?|on orders?|spend|buy|purchase)';
begin
  select x.* into p from private.db1a_offer_projection(p_offer_version_id) x;
  v_headline := private.ba1_plain_text(concat_ws(E'\n', p.title, p.summary));
  v_conditions := private.ba1_plain_text(concat_ws(E'\n', p.details, p.terms, p.redemption_instructions, p.disclosure));
  v_all := concat_ws(E'\n', v_headline, v_conditions, private.ba1_plain_text(concat_ws(E'\n', p.scope_group_name,
                     array_to_string(p.scope_item_names, E'\n'), p.event_title,
                     p.standard_benefit->>'free_item_label', p.certified_benefit->>'free_item_label')));
  v_flags := private.ba1_rule_flags(v_headline, v_all);

  -- "Free" in the headline while a purchase condition appears only below it.
  if regexp_replace(v_headline, '(gluten|grain|cruelty|fragrance|cage|sugar|dairy|scent|stress|hassle)[ -]free|free[ -](range|roaming)|feel free', ' ', 'g') ~ '\mfree\M'
     and v_headline !~ ('\m' || v_free_or_buy || '\M')
     and v_conditions ~ '\m(with|requires?|after|minimum|min\.?|must|spend)\M[^.\n]{0,40}\m(purchase|order|spend|buy|visit|\$?[0-9]+)\M' then
    v_flags := v_flags || 'claim_free: "Free" needs its condition in the title or summary, not only in the terms.'::text;
  end if;

  if exists (select 1 from public.offer_version_benefits b where b.offer_version_id = p_offer_version_id
             and (b.percent_bps > 7500 or b.get_discount_bps > 10000 or b.amount_minor > 50000
                  or b.buy_quantity > 20 or b.reward_quantity > 10)) then
    v_flags := v_flags || 'implausible_value: The reward is unusually large. We check it before it goes live.'::text;
  end if;
  if p.destination_url is not null and p.destination_url !~* '^https://[^/@\s]+(/|\?|$)' then
    v_flags := v_flags || 'unsafe_link: The offer link must be a normal https web address.'::text;
  end if;
  return v_flags || private.offer_screening_extra_flags(p_offer_version_id);
end $$;
revoke all on function private.screen_offer_version(uuid) from public, anon, authenticated;

-- A live offer shows the title of its linked event, so a new title is checked too.
create function private.ba1_guard_event_title() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_text text := private.ba1_plain_text(new.title);
begin
  if (select auth.uid()) is not null and not private.is_platform_admin()
     and exists (select 1 from public.offer_versions v where v.event_id = new.id and v.status in ('published', 'scheduled', 'paused'))
     and cardinality(private.ba1_rule_flags(v_text, v_text)) > 0 then
    raise exception 'A live offer links to this event, so this title needs our review. Choose another title or contact support.'
      using errcode = '23514', hint = 'event_title_review';
  end if;
  return new;
end $$;
revoke all on function private.ba1_guard_event_title() from public, anon, authenticated;
create trigger events_title_guard before update of title on public.events
  for each row when (new.title is distinct from old.title) execute function private.ba1_guard_event_title();

create table private.offer_screening_holds (
  id uuid primary key default gen_random_uuid(),
  offer_version_id uuid not null references public.offer_versions(id) on delete cascade,
  draft_revision integer not null,
  flags text[] not null check (cardinality(flags) > 0),
  status text not null default 'held' check (status in ('held', 'approved', 'rejected')),
  submitted_by uuid not null references auth.users(id),
  submitted_at timestamptz not null default now(),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_reason text,
  unique (offer_version_id, draft_revision),
  check ((status = 'held') = (decided_at is null))
);
create index offer_screening_holds_open_idx on private.offer_screening_holds(submitted_at) where status = 'held';
alter table private.offer_screening_holds enable row level security;
revoke all on private.offer_screening_holds from public, anon, authenticated;

-- The one step that makes a version live. Callers have locked the draft and
-- checked that it is ready.
create function private.ba1_make_offer_live(p_version public.offer_versions, p_actor uuid)
returns table(version_status text, published_at timestamptz)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  v_status text;
  v_published timestamptz;
begin
  v_status := case when p_version.starts_at is not null and p_version.starts_at > now() then 'scheduled' else 'published' end;
  -- CLAUDE-5: the previous live version is archived; published versions never change terms.
  update public.offer_versions v set status = 'archived'
  where v.offer_id = p_version.offer_id and v.id <> p_version.id and v.status in ('published','scheduled','paused');
  update public.offer_versions v set status = v_status, published_at = now()
  where v.id = p_version.id returning v.published_at into v_published;
  update public.offers o set current_version_id = p_version.id, status = 'active',
    published_at = coalesce(o.published_at, v_published), suspended_at = null,
    title = p_version.title, summary = p_version.summary, details = p_version.details,
    destination_url = p_version.source_url, starts_at = p_version.starts_at, expires_at = p_version.ends_at,
    updated_at = now()
  where o.id = p_version.offer_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor, 'structured_offer.publish', 'offer', p_version.offer_id, 'success',
          jsonb_build_object('version_id', p_version.id, 'version_number', p_version.version_number, 'status', v_status,
                             'open_ended', p_version.open_ended));
  return query select v_status, v_published;
end $$;
revoke all on function private.ba1_make_offer_live(public.offer_versions, uuid) from public, anon, authenticated;

create function private.ba1_assert_offer_ready(p_version public.offer_versions) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[];
begin
  if exists (select 1 from public.offers o where o.id = p_version.offer_id and o.status = 'expired') then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  v_issues := private.db1a_offer_issues(p_version.id);
  -- D6: the one issue with its own message, so the business knows what to choose.
  if 'end_choice_missing' = any (v_issues) then
    raise exception 'Choose an end date or No expiration before publishing' using errcode = '23514',
      hint = 'end_choice_missing', detail = array_to_string(v_issues, ',');
  end if;
  if cardinality(v_issues) > 0 then
    raise exception 'The offer is not ready to publish' using errcode = '23514', detail = array_to_string(v_issues, ',');
  end if;
end $$;
revoke all on function private.ba1_assert_offer_ready(public.offer_versions) from public, anon, authenticated;

-- Same signature. version_status is now also 'held': nothing went live, any
-- earlier version stays as it was, and the platform decides.
create or replace function public.publish_structured_offer(p_offer_version_id uuid, p_expected_revision integer)
returns table(offer_id uuid, offer_version_id uuid, version_number integer, version_status text, published_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_version public.offer_versions;
  v_hold private.offer_screening_holds;
  v_flags text[];
begin
  v_version := private.db1a_lock_draft(p_offer_version_id, p_expected_revision);
  perform private.ba1_assert_offer_ready(v_version);

  select h.* into v_hold from private.offer_screening_holds h
  where h.offer_version_id = v_version.id and h.draft_revision = v_version.draft_revision;
  if v_hold.status = 'rejected' then
    raise exception 'This offer was not approved (%). Change it, then publish again.', v_hold.decision_reason
      using errcode = '23514', hint = 'offer_rejected';
  end if;
  v_flags := private.screen_offer_version(v_version.id);
  if v_hold.id is null and cardinality(v_flags) > 0 then
    insert into private.offer_screening_holds(offer_version_id, draft_revision, flags, submitted_by)
    values (v_version.id, v_version.draft_revision, v_flags, v_uid) returning * into v_hold;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'structured_offer.hold', 'offer', v_version.offer_id, 'held',
            jsonb_build_object('version_id', v_version.id, 'draft_revision', v_version.draft_revision, 'flags', v_flags));
  end if;
  if v_hold.id is not null then
    return query select v_version.offer_id, v_version.id, v_version.version_number, 'held'::text, null::timestamptz;
    return;
  end if;
  return query select v_version.offer_id, v_version.id, v_version.version_number, l.version_status, l.published_at
    from private.ba1_make_offer_live(v_version, v_uid) l;
end $$;

-- What the business sees: open and refused holds on its current drafts.
create function public.organization_offer_holds(p_organization_id uuid)
returns table(offer_id uuid, offer_version_id uuid, hold_status text, reasons text[], decision_reason text, submitted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null
     or not private.can_manage_org(p_organization_id, array['owner','administrator','publisher','member']) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  return query
  select v.offer_id, v.id, h.status,
         array(select regexp_replace(f, '^[a-z_]+: ', '') from unnest(h.flags) f), h.decision_reason, h.submitted_at
  from private.offer_screening_holds h
  join public.offer_versions v on v.id = h.offer_version_id and v.draft_revision = h.draft_revision and v.status = 'draft'
  join public.offers o on o.id = v.offer_id
  where o.organization_id = p_organization_id and h.status in ('held', 'rejected')
  order by h.submitted_at desc;
end $$;
revoke all on function public.organization_offer_holds(uuid) from public, anon;
grant execute on function public.organization_offer_holds(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 5. Platform lists and decisions
-------------------------------------------------------------------------------
create function private.ba1_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'Give a reason of 3 to 500 characters' using errcode = '22023', hint = 'reason_required';
  end if;
  return btrim(p_reason);
end $$;
revoke all on function private.ba1_reason(text) from public, anon, authenticated;

create function public.platform_organizations(p_status text default null, p_query text default null,
                                              p_limit integer default 50, p_offset integer default 0)
returns table(organization_id uuid, public_name text, organization_kind text, is_business boolean, status text,
              verified_at timestamptz, public_email text, public_phone text, website_url text, owner_name text, owner_email text,
              terms_version text, terms_accepted_at timestamptz, live_offers integer, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select o.id, o.public_name, coalesce(o.organization_type_code, o.organization_type::text), private.ba1_is_business(o),
         o.status::text, o.verified_at, o.public_email, o.public_phone, o.website_url,
         w.full_name, w.email, a.terms_version, a.accepted_at,
         (select count(*)::integer from public.offers f where f.organization_id = o.id and f.status = 'active'),
         o.created_at, count(*) over ()
  from public.organizations o
  left join lateral (
    select nullif(btrim(p.full_name), '') as full_name, u.email::text as email
    from public.organization_memberships m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.organization_id = o.id and m.role = 'owner' and m.status = 'active'
    order by m.created_at limit 1) w on true
  left join lateral (
    select x.terms_version, x.accepted_at from private.organization_terms_acceptances x
    where x.organization_id = o.id order by x.accepted_at desc, x.id limit 1) a on true
  where not o.is_demo
    and o.organization_type_code is distinct from 'community_program'
    and (p_status is null or o.status::text = p_status or (p_status = 'waiting' and o.status in ('draft', 'submitted')))
    and (nullif(btrim(p_query), '') is null or strpos(lower(o.public_name), lower(btrim(p_query))) > 0)
  order by o.created_at desc, o.id
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;
revoke all on function public.platform_organizations(text, text, integer, integer) from public, anon;
grant execute on function public.platform_organizations(text, text, integer, integer) to authenticated;

create function public.platform_set_organization_status(p_organization_id uuid, p_action text, p_reason text)
returns table(organization_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_org public.organizations;
  v_to public.record_status;
begin
  if p_action is null or p_action not in ('approve', 'reject', 'suspend', 'reinstate') then
    raise exception 'Choose approve, reject, suspend or reinstate' using errcode = '22023';
  end if;
  select o.* into v_org from public.organizations o where o.id = p_organization_id for update;
  if v_org.id is null then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  if private.is_community_program(v_org.id) then
    raise exception 'Community programs are managed separately' using errcode = '22023';
  end if;
  v_to := case
    when p_action = 'approve' and v_org.status in ('draft', 'submitted') then 'active'
    when p_action = 'reject' and v_org.status in ('draft', 'submitted') then 'rejected'
    when p_action = 'suspend' and v_org.status = 'active' then 'suspended'
    when p_action = 'reinstate' and v_org.status = 'suspended' then 'active'
    when p_action = 'reinstate' and v_org.status = 'rejected' then 'submitted'
  end;
  if v_to is null then
    raise exception 'This organization is %, so it cannot be changed that way', v_org.status using errcode = '23514',
      hint = 'invalid_transition';
  end if;
  if p_action in ('approve', 'reject') and coalesce(v_org.organization_type_code, '') in ('shelter', 'rescue') then
    -- OT-1 sets the status and the verification date together.
    perform public.review_shelter_registration(v_org.id, p_action);
  else
    update public.organizations o set status = v_to where o.id = v_org.id;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization.' || p_action, 'organization', v_org.id, v_to::text,
          jsonb_build_object('from', v_org.status, 'to', v_to, 'reason', v_reason,
            'terms_accepted', exists (select 1 from private.organization_terms_acceptances a where a.organization_id = v_org.id)));
  return query select v_org.id, v_to::text;
end $$;
revoke all on function public.platform_set_organization_status(uuid, text, text) from public, anon;
grant execute on function public.platform_set_organization_status(uuid, text, text) to authenticated;

create function public.platform_held_offers()
returns table(hold_id uuid, offer_id uuid, offer_version_id uuid, organization_id uuid, business_name text, title text,
              summary text, details text, terms text, redemption_instructions text, destination_url text,
              disclosure text, scope_names text[], event_title text, image_path text,
              standard_benefit jsonb, certified_benefit jsonb, reasons text[], submitted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select h.id, p.offer_id, p.offer_version_id, p.organization_id, p.business_name, p.title, p.summary, p.details, p.terms,
         p.redemption_instructions, p.destination_url,
         p.disclosure, array_remove(p.scope_group_name || p.scope_item_names, null), p.event_title, p.image_path, p.standard_benefit, p.certified_benefit,
         array(select regexp_replace(f, '^[a-z_]+: ', '') from unnest(h.flags) f), h.submitted_at
  from private.offer_screening_holds h
  join public.offer_versions v on v.id = h.offer_version_id and v.draft_revision = h.draft_revision and v.status = 'draft'
  cross join lateral private.db1a_offer_projection(v.id) p
  where h.status = 'held'
  order by h.submitted_at, h.id
  limit 200;
end $$;
revoke all on function public.platform_held_offers() from public, anon;
grant execute on function public.platform_held_offers() to authenticated;

create function public.platform_review_held_offer(p_hold_id uuid, p_decision text, p_reason text)
returns table(offer_id uuid, hold_status text, version_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_hold private.offer_screening_holds;
  v_version public.offer_versions;
  v_live text;
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject' using errcode = '22023';
  end if;
  select h.* into v_hold from private.offer_screening_holds h where h.id = p_hold_id;
  if v_hold.id is null then
    raise exception 'Held offer not found' using errcode = 'P0002';
  end if;
  -- Same lock order as publishing: offer, version, hold. This also refuses a
  -- draft that changed after it was held, and a business that is not active.
  v_version := private.db1a_lock_draft(v_hold.offer_version_id, v_hold.draft_revision);
  select h.* into v_hold from private.offer_screening_holds h where h.id = p_hold_id for update;
  if v_hold.status <> 'held' then
    raise exception 'This offer is already %', v_hold.status using errcode = '23514', hint = 'already_decided';
  end if;
  if p_decision = 'approve' then
    if exists (select 1 from public.offers o where o.id = v_version.offer_id and o.status = 'suspended') then
      raise exception 'The business paused this offer. It can be approved after they resume it.'
        using errcode = '23514', hint = 'offer_paused';
    end if;
    perform private.ba1_assert_offer_ready(v_version);
    select l.version_status into v_live from private.ba1_make_offer_live(v_version, v_uid) l;
  end if;
  update private.offer_screening_holds h
  set status = case p_decision when 'approve' then 'approved' else 'rejected' end,
      decided_by = v_uid, decided_at = now(), decision_reason = v_reason
  where h.id = v_hold.id returning h.* into v_hold;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.hold_' || p_decision, 'offer', v_version.offer_id, v_hold.status,
          jsonb_build_object('hold_id', v_hold.id, 'version_id', v_version.id, 'flags', v_hold.flags, 'reason', v_reason));
  return query select v_version.offer_id, v_hold.status, v_live;
end $$;
revoke all on function public.platform_review_held_offer(uuid, text, text) from public, anon;
grant execute on function public.platform_review_held_offer(uuid, text, text) to authenticated;

create function public.platform_organization_members(p_organization_id uuid)
returns table(user_id uuid, full_name text, email text, role text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select m.user_id, nullif(btrim(p.full_name), ''), u.email::text, m.role, m.status, m.created_at
  from public.organization_memberships m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_organization_id
  order by m.status = 'active' desc, m.created_at, m.user_id;
end $$;
revoke all on function public.platform_organization_members(uuid) from public, anon;
grant execute on function public.platform_organization_members(uuid) to authenticated;

create function public.platform_deactivate_membership(p_organization_id uuid, p_user_id uuid, p_reason text)
returns table(user_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_member public.organization_memberships;
begin
  -- The organization lock keeps two removals from each seeing the other owner.
  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if private.is_community_program(p_organization_id) then
    raise exception 'Community programs are managed separately' using errcode = '22023';
  end if;
  select m.* into v_member from public.organization_memberships m
  where m.organization_id = p_organization_id and m.user_id = p_user_id for update;
  if v_member.user_id is null then
    raise exception 'Membership not found' using errcode = 'P0002';
  end if;
  if v_member.status = 'active' and v_member.role = 'owner' and not exists (
       select 1 from public.organization_memberships m where m.organization_id = p_organization_id
         and m.user_id <> p_user_id and m.role = 'owner' and m.status = 'active') then
    raise exception 'This is the only owner. Suspend the organization or add another owner first.'
      using errcode = '23514', hint = 'last_owner';
  end if;
  if v_member.status <> 'revoked' then
    update public.organization_memberships m set status = 'revoked'
    where m.organization_id = p_organization_id and m.user_id = p_user_id;
    insert into private.organization_membership_removals(organization_id, user_id) values (p_organization_id, p_user_id)
    on conflict (organization_id, user_id) do update set removed_at = now();
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'organization_membership.deactivate', 'organization', p_organization_id, 'revoked',
            jsonb_build_object('user_id', p_user_id, 'role', v_member.role, 'from', v_member.status, 'reason', v_reason));
  end if;
  return query select p_user_id, 'revoked'::text;
end $$;
revoke all on function public.platform_deactivate_membership(uuid, uuid, text) from public, anon;
grant execute on function public.platform_deactivate_membership(uuid, uuid, text) to authenticated;

-- Names for the adoption evidence review cards.
create function public.platform_adoption_review_names(p_review_ids uuid[])
returns table(review_id uuid, pet_name text, guardian_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select r.id, p.name, nullif(btrim(g.full_name), '')
  from public.adoption_evidence_reviews r
  join public.pets p on p.id = r.pet_id
  left join public.profiles g on g.id = r.submitted_by
  where r.id = any(p_review_ids[1:100]);
end $$;
revoke all on function public.platform_adoption_review_names(uuid[]) from public, anon;
grant execute on function public.platform_adoption_review_names(uuid[]) to authenticated;

-------------------------------------------------------------------------------
-- 6. Codes work only while the business is active
-------------------------------------------------------------------------------
-- Used by both the code check and the confirmation, so both give this answer.
create or replace function private.d5_find_redeemable_token(p_code text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_token uuid;
  v_status text;
begin
  select t.id, g.status::text into v_token, v_status
  from private.secure_tokens t
  join public.offer_claims c on c.id = t.target_id and t.target_type = 'offer_claim'
  join public.offers o on o.id = c.offer_id
  join public.organizations g on g.id = o.organization_id
  where t.token_digest = private.d5_redeem_digest(p_code) and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null and (t.expires_at is null or t.expires_at > now())
    and c.status in ('claimed', 'reserved')
    and private.can_manage_org(o.organization_id, array['owner', 'administrator', 'publisher', 'member']);
  if v_token is not null and v_status <> 'active' then
    raise exception 'This business is paused on Shelter Pawtners, so this code cannot be used right now. Do not give the reward. The business owner can contact support.'
      using errcode = 'P0001', hint = 'business_not_active';
  end if;
  return v_token;
end $$;

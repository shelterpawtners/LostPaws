-- SA-1 (issue 607): every in-store offer shows a street address.
--
-- Addresses stay in public.organization_locations. This adds:
--   1. address_confirmed_at: the business confirmed that Guardians may see the
--      address. Addresses typed earlier (sign-up, imported listings) prefill the
--      form and stay private until then, because a mobile business may have
--      entered a home address.
--   2. save_business_address: add, edit and confirm an address.
--   3. Publishing any offer that is not online-only needs a confirmed address.
--      Offers that are already live are not touched.
--   4. offer_shop_addresses and public_partner_profile_details: the public reads.
--
-- Rollback: restore ba1_assert_offer_ready and public_partner_profile_details
-- from 20261230100000, restore locations_public_read from 20260906091449, then
-- drop the two public functions, the helper and the column.

alter table public.organization_locations add column address_confirmed_at timestamptz;
comment on column public.organization_locations.address_confirmed_at is
  'When the business confirmed that Guardians may see this street address. Null: not shown.';

-- One definition of an address a Guardian can go to, for publishing and for
-- every public read.
create function private.sa1_is_shop_address(p_location public.organization_locations) returns boolean
language sql immutable set search_path = '' as $$
  select p_location.address_confirmed_at is not null
    and p_location.location_type = 'physical'
    and nullif(btrim(p_location.street_address_1), '') is not null
    and nullif(btrim(p_location.city), '') is not null
    and nullif(btrim(p_location.state_province), '') is not null
    and nullif(btrim(p_location.postal_code), '') is not null
$$;
revoke all on function private.sa1_is_shop_address(public.organization_locations) from public, anon, authenticated;

-- Members read their own locations. Everyone else reads addresses through the
-- functions below.
alter policy locations_public_read on public.organization_locations
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));

-------------------------------------------------------------------------------
-- 1. Add, edit and confirm an address
-------------------------------------------------------------------------------
-- p_location_id null means the primary location, created when there is none.
create function public.save_business_address(
  p_organization_id uuid, p_street_address_1 text, p_city text, p_state text, p_postal_code text,
  p_street_address_2 text default null, p_location_id uuid default null)
returns table(location_id uuid, confirmed_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_street text := btrim(coalesce(p_street_address_1, ''));
  v_street_2 text := nullif(btrim(coalesce(p_street_address_2, '')), '');
  v_city text := btrim(coalesce(p_city, ''));
  v_state text := upper(btrim(coalesce(p_state, '')));
  v_postal text := btrim(coalesce(p_postal_code, ''));
  v_location public.organization_locations;
begin
  if v_uid is null
     or not private.can_manage_org(p_organization_id, array['owner','administrator','publisher']) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if v_street = '' or length(v_street) > 200 or length(v_street_2) > 100 then
    raise exception 'Enter the street address' using errcode = '22023', hint = 'street';
  end if;
  if v_city = '' or length(v_city) > 100 then
    raise exception 'Enter the city' using errcode = '22023', hint = 'city';
  end if;
  if v_state !~ '^[A-Z]{2}$' then
    raise exception 'Enter the two-letter state' using errcode = '22023', hint = 'state';
  end if;
  if v_postal !~ '^[0-9]{5}(-[0-9]{4})?$' then
    raise exception 'Enter a 5-digit ZIP code' using errcode = '22023', hint = 'postal';
  end if;

  -- One address change at a time per business, so two first saves make one row.
  perform 1 from public.organizations o where o.id = p_organization_id for no key update;
  select l.* into v_location from public.organization_locations l
  where l.organization_id = p_organization_id
    and (l.id = p_location_id or (p_location_id is null and l.is_primary))
  for update;

  if v_location.id is null then
    if p_location_id is not null then
      raise exception 'Location not found' using errcode = 'P0002';
    end if;
    insert into public.organization_locations(organization_id, location_type, street_address_1, street_address_2,
      city, state_province, postal_code, is_primary, is_demo, created_by, address_confirmed_at)
    select o.id, 'physical', v_street, v_street_2, v_city, v_state, v_postal, true, o.is_demo, v_uid, now()
    from public.organizations o where o.id = p_organization_id
    returning * into v_location;
  else
    update public.organization_locations l
    set location_type = 'physical', street_address_1 = v_street, street_address_2 = v_street_2,
        city = v_city, state_province = v_state, postal_code = v_postal,
        -- Coordinates belong to the old address once it changes.
        latitude = case when (l.street_address_1, l.city, l.state_province, l.postal_code)
                             is not distinct from (v_street, v_city, v_state, v_postal) then l.latitude end,
        longitude = case when (l.street_address_1, l.city, l.state_province, l.postal_code)
                             is not distinct from (v_street, v_city, v_state, v_postal) then l.longitude end,
        address_confirmed_at = now(), updated_at = now()
    where l.id = v_location.id
    returning l.* into v_location;
  end if;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization.address_save', 'organization', p_organization_id, 'success',
          jsonb_build_object('location_id', v_location.id));
  return query select v_location.id, v_location.address_confirmed_at;
end $$;
revoke all on function public.save_business_address(uuid, text, text, text, text, text, uuid) from public, anon;
grant execute on function public.save_business_address(uuid, text, text, text, text, text, uuid) to authenticated;

-------------------------------------------------------------------------------
-- 2. In-store offers need an address to publish
-------------------------------------------------------------------------------
-- Same body as 20261230100000 plus the last check. publish_structured_offer
-- and platform_review_held_offer both call it, so screening is unchanged.
create or replace function private.ba1_assert_offer_ready(p_version public.offer_versions) returns void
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
  if exists (select 1 from public.offer_locations ol
             where ol.offer_version_id = p_version.id and ol.applicability <> 'online')
     and not exists (select 1 from public.offers o
                     join public.organization_locations l on l.organization_id = o.organization_id
                     where o.id = p_version.offer_id and private.sa1_is_shop_address(l)) then
    raise exception 'Add the shop address before publishing an in-store offer' using errcode = '23514',
      hint = 'shop_address_missing';
  end if;
end $$;

-------------------------------------------------------------------------------
-- 3. Public reads
-------------------------------------------------------------------------------
-- Addresses for offers that have been live, so a Guardian with a claimed code
-- still finds the shop after the offer ends. Nothing for a business that is
-- waiting, suspended, demo or hidden by moderation.
create function public.offer_shop_addresses(p_offer_ids uuid[])
returns table(offer_id uuid, location_id uuid, street_address_1 text, street_address_2 text,
              city text, state text, postal_code text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if cardinality(p_offer_ids) > 200 then
    raise exception 'Ask for at most 200 offers' using errcode = '22023';
  end if;
  return query
  select f.id, l.id, l.street_address_1, l.street_address_2, l.city, l.state_province, l.postal_code
  from public.offers f
  join public.organizations o on o.id = f.organization_id
  join public.organization_locations l on l.organization_id = o.id
  where f.id = any (p_offer_ids)
    and f.published_at is not null
    and o.status = 'active'
    and not o.is_demo
    and private.sa1_is_shop_address(l)
    -- An online-only offer has no counter to find.
    and exists (select 1 from public.offer_versions v
                join public.offer_locations ol on ol.offer_version_id = v.id
                where v.offer_id = f.id and ol.applicability <> 'online')
    and not exists (select 1 from public.organization_partner_profiles p
                    where p.organization_id = o.id and p.publication_status in ('suspended', 'removed'))
  order by f.id, l.is_primary desc, l.created_at, l.id;
end $$;
revoke all on function public.offer_shop_addresses(uuid[]) from public;
grant execute on function public.offer_shop_addresses(uuid[]) to anon, authenticated;

-- Same body as 20261230100000; locations gain the confirmed street address.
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
      select jsonb_agg(jsonb_build_object('city', l.city, 'state', l.state_province, 'postal', l.postal_code,
        'street', case when private.sa1_is_shop_address(l) then l.street_address_1 end,
        'street2', case when private.sa1_is_shop_address(l) then l.street_address_2 end)
        order by l.is_primary desc, l.created_at, l.id)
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
$function$;

-- R5 CB11 (#442, #252): a suspended, rejected or expired organization no
-- longer appears on its public business page, the public profile read or the
-- directory. Found by the CB11 read-back tests: offers already required an
-- active organization, but the three profile reads checked only the profile's
-- own publication status, so a platform-suspended business stayed public and
-- was labelled "Participating Partner".
--
-- Narrow on purpose: draft and submitted organizations keep today's behaviour
-- (whether a draft organization may show a published profile is a separate
-- product question, raised on #442). Same columns, filters and order
-- otherwise; definitions copied from 20261208120000 (directory, details) and
-- 20260911222000 (profile).

create or replace function public.public_partner_directory(
  p_category text default null,
  p_state text default null,
  p_city text default null,
  p_mode text default null,
  p_species text default null
)
returns table(
  organization_id uuid,
  business_name text,
  description text,
  city text,
  state text,
  business_model text,
  participation_state text,
  logo_path text
)
language sql stable security definer set search_path = '' as $$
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
    and o.status not in ('suspended', 'rejected', 'expired')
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
$$;

create or replace function public.public_partner_profile_details(p_organization_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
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
    and o.status not in ('suspended', 'rejected', 'expired')
$$;

create or replace function public.public_partner_profile(p_organization_id uuid)
returns table(
  business_name text,
  description text,
  about text,
  website_url text,
  public_email text,
  public_phone text,
  booking_url text,
  order_url text,
  service_area text,
  business_model text,
  participation_state text
)
language sql
stable
security definer
set search_path = ''
as $$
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
    and o.status not in ('suspended', 'rejected', 'expired')
$$;

revoke all on function public.public_partner_directory(text, text, text, text, text) from public;
grant execute on function public.public_partner_directory(text, text, text, text, text) to anon, authenticated;
revoke all on function public.public_partner_profile_details(uuid) from public;
grant execute on function public.public_partner_profile_details(uuid) to anon, authenticated;
revoke all on function public.public_partner_profile(uuid) from public;
grant execute on function public.public_partner_profile(uuid) to anon, authenticated;

-- R5 C2 (#442): show the business's own logo on public offer and business
-- pages instead of an initials tile (design pilot REPORT decision 2).
--
-- The logo already exists: owners upload it to the public
-- `organization-assets` bucket (#340) and `organizations.logo_path` points to
-- it. Anonymous clients cannot read `organizations` (20260911214500), so the
-- three curated public read paths now return the path:
--
--   public_partner_directory       -> new column  logo_path
--   public_partner_profile_details -> new key     logo_path
--   public_structured_offers       -> new column  business_logo_path
--
-- Only a path the upload flow could have written is exposed: inside the
-- organization's own folder, a plain file name, and a raster image extension
-- (the editor accepts JPEG, PNG and WEBP). Anything else reads as null and the
-- page keeps its initials fallback. Publication and demo rules are unchanged.
-- The offer projection (and so the as-claimed snapshots) is not touched: a
-- logo is live business identity, not part of an offer version.

create function private.public_business_logo_path(p_organization_id uuid, p_logo_path text)
returns text
language sql immutable set search_path = '' as $$
  select case
    when p_logo_path ~* ('^' || p_organization_id::text || '/[a-z0-9][a-z0-9_-]*(\.[a-z0-9_-]+)*\.(jpe?g|png|webp)$')
      then p_logo_path
  end
$$;
revoke all on function private.public_business_logo_path(uuid, text) from public, anon, authenticated;

-- Directory: same filters and order, plus the logo.
drop function public.public_partner_directory(text, text, text, text, text);
create function public.public_partner_directory(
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
revoke all on function public.public_partner_directory(text, text, text, text, text) from public;
grant execute on function public.public_partner_directory(text, text, text, text, text) to anon, authenticated;

-- Business page: same object, plus the logo.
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
$$;
revoke all on function public.public_partner_profile_details(uuid) from public;
grant execute on function public.public_partner_profile_details(uuid) to anon, authenticated;

-- Offers: same rows (D6 definition), plus the business logo. The logo shows
-- whether or not the business has published a profile, as its name does.
drop function public.public_structured_offers(uuid, text, uuid);
create function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean, business_logo_path text)
language sql stable security definer set search_path = '' as $$
  select p.*, private.public_business_logo_path(g.id, g.logo_path)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid) to anon;
grant execute on function public.public_structured_offers(uuid, text, uuid) to authenticated;

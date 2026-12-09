-- R5 CB15 (#442): one public directory listing for the claimable page.
-- Contract: docs/data/SHELTER-PRELOAD-ROYAL-OAK.md ("public_directory_listing").
--   * anon and authenticated; security definer; same visibility rule as
--     public_directory_listings: unclaimed, claim_pending and claimed only,
--     never suppressed or merged, never demo.
--   * returns the list columns plus the street address, organization type,
--     source system code, the public source URL, when the source was observed
--     and the curated public email.
--   * never returns claim, claimant, evidence or verification data.
--   * an unknown or hidden id returns no row, not an error.
-- source_reference is returned only when it is a public http(s) URL, so an
-- internal import key never reaches the page.

create function public.public_directory_listing(p_listing_id uuid)
returns table(listing_id uuid, display_name text, category text, city text, state_province text, postal_code text,
              website_url text, public_phone text, listing_status text, organization_id uuid, is_participating boolean,
              street_address_1 text, organization_type_code text, source_system text, source_reference text,
              source_observed_at timestamptz, public_email text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.display_name, c.label, l.city, l.state_province, l.postal_code, l.website_url, l.public_phone,
         l.listing_status,
         case when l.listing_status = 'claimed' then l.organization_id end,
         coalesce(l.listing_status = 'claimed' and o.status = 'active', false),
         l.street_address_1, l.organization_type_code, s.code,
         case when l.source_reference ~* '^https?://' then l.source_reference end,
         l.source_observed_at, l.public_email
  from public.organization_directory_listings l
  join public.source_systems s on s.id = l.source_system_id
  left join public.partner_categories c on c.code = l.category_code
  left join public.organizations o on o.id = l.organization_id
  where l.id = p_listing_id
    and l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
    and l.is_demo = false
$$;
revoke all on function public.public_directory_listing(uuid) from public;
grant execute on function public.public_directory_listing(uuid) to anon, authenticated;

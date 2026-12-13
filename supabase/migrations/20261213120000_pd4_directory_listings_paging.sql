-- PD-4 (#513): page the public directory listing read.
--
-- After PD-1 batch 1 the directory holds 192 public listings, but
-- public_directory_listings returned at most 100 rows with no way to ask for the
-- next ones, and no shelter or rescue code, so the app made one extra
-- public_directory_listing call per row to learn it. This replaces the read
-- (same name, same rows, same visibility) with:
--   * organization_type_code on each row (ends the per-row lookups);
--   * p_organization_types: keep only these codes (for example
--     '{shelter,rescue}'), filtered before paging;
--   * p_offset: rows to skip, for "show more" paging in a stable order
--     (display_name, id);
--   * total_count: rows matching every filter, before limit and offset;
--     shelter_count and rescue_count: rows matching every filter except
--     p_organization_types, so a type filter can show its counts.
-- The page size cap stays 100. Existing callers pass only the original named
-- arguments and keep working; the extra columns are ignored by the running app.
-- Visibility is unchanged: unclaimed, claim_pending and claimed, non-demo.

drop function public.public_directory_listings(text, text, text, text, integer);

create function public.public_directory_listings(
  p_query text default null,
  p_city text default null,
  p_postal_code text default null,
  p_category text default null,
  p_limit integer default 50,
  p_organization_types text[] default null,
  p_offset integer default 0
)
returns table(listing_id uuid, display_name text, category text, city text, state_province text, postal_code text,
              website_url text, public_phone text, listing_status text, organization_id uuid, is_participating boolean,
              organization_type_code text, total_count bigint, shelter_count bigint, rescue_count bigint)
language sql stable security definer set search_path = '' as $$
  with matched as (
    select l.id, l.display_name, c.label, l.city, l.state_province, l.postal_code, l.website_url, l.public_phone,
           l.listing_status,
           case when l.listing_status = 'claimed' then l.organization_id end as organization_id,
           coalesce(l.listing_status = 'claimed' and o.status = 'active', false) as is_participating,
           l.organization_type_code,
           count(*) filter (where l.organization_type_code = 'shelter') over () as shelter_count,
           count(*) filter (where l.organization_type_code = 'rescue') over () as rescue_count
    from public.organization_directory_listings l
    left join public.partner_categories c on c.code = l.category_code
    left join public.organizations o on o.id = l.organization_id
    where l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
      and l.is_demo = false
      and (p_query is null or l.normalized_name like '%' || btrim(regexp_replace(lower(p_query), '[^a-z0-9]+', ' ', 'g')) || '%')
      and (p_city is null or lower(l.city) = lower(btrim(p_city)))
      and (p_postal_code is null or l.postal_code = btrim(p_postal_code))
      and (p_category is null or l.category_code = p_category or lower(c.label) = lower(p_category))
  ),
  typed as (
    select m.*, count(*) over () as total_count
    from matched m
    where p_organization_types is null or m.organization_type_code = any(p_organization_types)
  )
  select t.id, t.display_name, t.label, t.city, t.state_province, t.postal_code, t.website_url, t.public_phone,
         t.listing_status, t.organization_id, t.is_participating, t.organization_type_code,
         t.total_count, t.shelter_count, t.rescue_count
  from typed t
  order by t.display_name, t.id
  offset greatest(0, coalesce(p_offset, 0))
  limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;
revoke all on function public.public_directory_listings(text, text, text, text, integer, text[], integer) from public;
grant execute on function public.public_directory_listings(text, text, text, text, integer, text[], integer) to anon, authenticated;

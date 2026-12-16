-- Read-only snapshot of every directory listing, for the import review (#513).
-- Includes hidden, suppressed and claimed rows so the review sees what the import will see.
-- Organization-level public facts only; no person data.
--   psql "$DB_URL" -qAtf scripts/sql/export-directory-listings.sql > snapshot.json
-- Run as a role that can read organization_directory_listings (postgres locally).
begin transaction read only;
select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'display_name', l.display_name,
    'organization_type_code', l.organization_type_code,
    'street_address_1', l.street_address_1,
    'city', l.city,
    'state_province', l.state_province,
    'postal_code', l.postal_code,
    'public_phone', l.public_phone,
    'public_email', l.public_email,
    'website_url', l.website_url,
    'source_url', l.source_url,
    'source_observed_at', l.source_observed_at,
    'source_system', s.code,
    'source_reference', l.source_reference,
    'listing_status', l.listing_status,
    'status_reason', l.status_reason,
    'is_demo', l.is_demo
  ) order by l.display_name), '[]'::jsonb)
from public.organization_directory_listings l
left join public.source_systems s on s.id = l.source_system_id;
commit;

-- #252 P2: admin claim review screen. claim_review_queue() lists pending
-- listing claims but not who is claiming or how to check them. Until the
-- claim PIN email is live, claims fall back to administrator review, so the
-- reviewer needs the claimant and the listing's public contact details.
--
-- claim_review_detail(request_id): platform administrators only. Returns the
-- claimant's name and sign-in email, their stated role and message, and the
-- listing's public contact details for a callback or document check. Read
-- only; decisions still go through review_organization_claim.
create function public.claim_review_detail(p_request_id uuid)
returns table(request_id uuid, requester_name text, requester_email text, claimant_role_title text, message text,
              listing_id uuid, listing_name text, listing_status text, listing_city text, listing_state text,
              listing_email text, listing_phone text, listing_website text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select r.id, coalesce(nullif(btrim(p.full_name), ''), 'Name not provided'), u.email::text, r.claimant_role_title,
         r.reason, l.id, l.display_name, l.listing_status, l.city, l.state_province, l.public_email, l.public_phone,
         l.website_url
  from public.organization_access_requests r
  join public.organization_directory_listings l on l.id = r.directory_listing_id
  left join public.profiles p on p.id = r.requester_id
  left join auth.users u on u.id = r.requester_id
  where r.id = p_request_id;
end $$;
revoke all on function public.claim_review_detail(uuid) from public, anon;
grant execute on function public.claim_review_detail(uuid) to authenticated;

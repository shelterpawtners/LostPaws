-- CL-08 (#549): claim a listing without an account, by an emailed sign-in
-- link. Owner request 2026-12-11 (Jim, "Start the task"); design in
-- docs/data/CLAIM-EMAIL-LINK-CL-08.md.
--
--   * A signed-out visitor enters a name, role and work email on the listing.
--     claim_email_eligibility (anon) says whether that email may claim it:
--     the listing's own public email exactly, or a mailbox on the listing's
--     own website domain (the CL-04B rule; shared hosts and free mail never
--     qualify). It reveals nothing that the public listing does not already
--     show.
--   * If it may, the client asks Supabase Auth for an email sign-in link to
--     that address. Opening the link proves the visitor controls the mailbox
--     and signs them in (a new account is a shelter or business account).
--   * claim_listing_with_verified_email (signed in) re-checks everything on
--     the server: the account's confirmed email must match the listing, and
--     the session must come from an email link opened in the last 30 minutes
--     (the JWT `amr` claim). It submits the claim and records a `verified`
--     email check. It never approves: every claim made this way waits for a
--     platform administrator, as shelter claims always have.

-- 1. A verification may now record an email sign-in link.
alter table private.organization_claim_verifications
  drop constraint organization_claim_verifications_code_mode_check;
alter table private.organization_claim_verifications
  add constraint organization_claim_verifications_code_mode_check
  check (code_mode is null or code_mode in ('local', 'provider', 'email_link'));

-- 2. Which listing email rule an address meets, or null.
create function private.cl08_email_destination_kind(p_listing public.organization_directory_listings, p_email text)
returns text
language plpgsql stable set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_mailbox text;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+$' or char_length(v_email) > 254 then
    return null;
  end if;
  if p_listing.public_email is not null and v_email = p_listing.public_email then
    return 'listing_email';
  end if;
  v_mailbox := split_part(v_email, '@', 1);
  if private.cl04b_domain_eligible(p_listing.website_domain)
     and split_part(v_email, '@', 2) = p_listing.website_domain
     and v_mailbox ~ '^[a-z0-9]([a-z0-9._%+-]{0,62}[a-z0-9])?$' and v_mailbox not like '%..%' then
    return 'domain_email';
  end if;
  return null;
end $$;
revoke all on function private.cl08_email_destination_kind(public.organization_directory_listings, text)
  from public, anon, authenticated;

-- 3. Public check before the link is sent.
--    eligible | no_match | unavailable (not listed, hidden, demo or claimed).
create function public.claim_email_eligibility(p_listing_id uuid, p_email text)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_listing public.organization_directory_listings;
begin
  select * into v_listing from public.organization_directory_listings l
  where l.id = p_listing_id and l.listing_status in ('unclaimed', 'claim_pending') and l.is_demo = false;
  if not found then
    return 'unavailable';
  end if;
  return case when private.cl08_email_destination_kind(v_listing, p_email) is null then 'no_match' else 'eligible' end;
end $$;
revoke all on function public.claim_email_eligibility(uuid, text) from public;
grant execute on function public.claim_email_eligibility(uuid, text) to anon, authenticated;

-- 4. Reason shown to a claimant whose link-verified claim waits for review.
create or replace function private.cl04b_reason_message(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case p_code
    when 'no_usable_destination' then 'This listing has no email we can send a code to, so our team will check your claim by hand.'
    when 'contact_recently_changed' then 'This listing''s contact details changed recently, so our team will check your claim by hand.'
    when 'shared_destination' then 'This listing shares contact details with another business, so our team will check your claim by hand.'
    when 'manual_check' then 'Your claim needs a quick manual check by our team.'
    when 'organization_type' then 'Shelters and rescues are confirmed by our team after email verification.'
    when 'claimant_velocity' then 'Your account made other recent claims, so our team will check this one by hand.'
    when 'new_account' then 'New accounts are checked by our team, so we will review this claim by hand.'
    when 'send_budget_exhausted' then 'We cannot send more codes today, so our team will check your claim by hand.'
    when 'demo_mismatch' then 'Our team will check this claim by hand.'
    when 'possible_duplicate' then 'This business may already be on ShelterPawtners, so our team will connect your claim by hand.'
    when 'listing_incomplete' then 'This listing is missing address details, so our team will check your claim by hand.'
    when 'email_link_review' then 'Claims made with an email link are confirmed by our team before you get access.'
    else 'Our team will check this claim by hand.'
  end
$$;

-- 5. Finish the claim after the link signs the visitor in.
create function public.claim_listing_with_verified_email(
  p_listing_id uuid,
  p_role_title text,
  p_message text default null
)
returns table(request_id uuid, request_status text, verification_state text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_confirmed timestamptz;
  v_link_at timestamptz;
  v_listing public.organization_directory_listings;
  v_kind text;
  v_req_id uuid;
  v_req public.organization_access_requests;
  v_reasons text[] := '{}';
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Open the sign-in link from your email first' using errcode = '42501', hint = 'sign_in_required';
  end if;
  select lower(btrim(u.email)), u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = v_uid;
  if v_email is null or v_confirmed is null then
    raise exception 'Confirm your email first' using errcode = '42501', hint = 'email_unconfirmed';
  end if;
  -- The session must come from an email link or code opened in the last 30
  -- minutes, so a password session or an old account cannot skip the mailbox.
  select max(to_timestamp((a->>'timestamp')::double precision)) into v_link_at
  from jsonb_array_elements(coalesce((select auth.jwt())->'amr', '[]'::jsonb)) a
  where a->>'method' in ('otp', 'magiclink', 'email/signup') and a->>'timestamp' ~ '^[0-9]+(\.[0-9]+)?$';
  if v_link_at is null or v_link_at < now() - interval '30 minutes' then
    raise exception 'Your sign-in link has expired. Send a new one'
      using errcode = '42501', hint = 'link_expired';
  end if;

  select * into v_listing from public.organization_directory_listings l
  where l.id = p_listing_id and l.is_demo = false;
  if not found or v_listing.listing_status in ('suppressed', 'merged') then
    raise exception 'This listing is not available' using errcode = '23514', hint = 'listing_unavailable';
  end if;
  v_kind := private.cl08_email_destination_kind(v_listing, v_email);
  if v_kind is null then
    raise exception 'This email does not match the listing'
      using errcode = '42501', hint = 'email_not_eligible';
  end if;

  -- Same checks, lock and idempotency as a signed-in claim.
  select s.request_id into v_req_id
  from public.submit_organization_claim(p_listing_id, p_role_title, p_message) s;
  select * into v_req from public.organization_access_requests r where r.id = v_req_id for update;

  -- One verified link record per claim.
  select v.id into v_id from private.organization_claim_verifications v
  where v.access_request_id = v_req.id and v.code_mode = 'email_link' and v.status = 'verified';
  if v_id is not null then
    return query select v_req.id, v_req.status, 'verified'::text, false;
    return;
  end if;
  perform private.cl04b_cancel_open(v_req.id, null, 'email_link_verified');

  if v_listing.organization_type_code in ('shelter', 'rescue') then
    v_reasons := v_reasons || 'organization_type'::text;
  else
    v_reasons := v_reasons || 'email_link_review'::text;
  end if;
  if v_listing.contact_changed_at > now() - interval '30 days' then
    v_reasons := v_reasons || 'contact_recently_changed'::text;
  end if;
  if private.cl04b_shared_destination(v_listing) then
    v_reasons := v_reasons || 'shared_destination'::text;
  end if;
  if exists (select 1 from public.organization_access_requests r
             where r.directory_listing_id = v_listing.id and r.status = 'pending' and r.requester_id <> v_uid) then
    v_reasons := v_reasons || 'contested'::text;
  end if;

  insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id, status,
                                                       match_result, manual_reasons, channel, destination,
                                                       destination_kind, code_mode, verified_at, closed_at,
                                                       close_reason, is_demo)
  values (v_req.id, v_listing.id, v_uid, 'verified',
          jsonb_build_object('result', 'email_link', 'link_opened_at', v_link_at), v_reasons, 'email', v_email,
          v_kind, 'email_link', now(), now(), 'verified', v_listing.is_demo)
  returning id into v_id;
  perform private.cl04b_audit(v_uid, 'organization_claim_verification.email_link', v_id, 'verified',
                              jsonb_build_object('destination_kind', v_kind, 'reasons', to_jsonb(v_reasons)));
  return query select v_req.id, v_req.status, 'verified'::text, true;
end $$;
revoke all on function public.claim_listing_with_verified_email(uuid, text, text) from public, anon;
grant execute on function public.claim_listing_with_verified_email(uuid, text, text) to authenticated;

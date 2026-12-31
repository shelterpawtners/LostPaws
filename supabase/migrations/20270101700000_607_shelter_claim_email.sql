-- #607: approving a shelter or rescue claim checks the claimant's email.
--   * The claimant's confirmed sign-in email, or the mailbox they proved with a
--     code or link for this claim, must be the listed email, or be on the
--     listing's own website domain or its listed email's domain. Free mail and
--     shared hosts count only as the exact listed address.
--   * Phone methods do not approve these claims.
-- Checked in the shared approval step, so every caller gets it. Claims already
-- approved are not touched. Businesses are unchanged.
-- Forward-only. Undo: a new migration restoring cl04_approve_claim from
-- 20261209100000.

create function private.cl04_shelter_email_matches(p_listing public.organization_directory_listings, p_email text)
returns boolean
language sql stable set search_path = '' as $$
  select private.cl08_email_destination_kind(p_listing, p_email) is not null
      or coalesce(
           lower(btrim(p_email)) ~ '^[^@\s]+@[^@\s]+$'
           and private.cl04b_domain_eligible(split_part(p_listing.public_email, '@', 2))
           and split_part(lower(btrim(p_email)), '@', 2) = split_part(p_listing.public_email, '@', 2), false)
$$;

create function private.cl04_assert_shelter_claim(
  p_request public.organization_access_requests,
  p_listing public.organization_directory_listings,
  p_verification_method text
)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_verification_method in ('phone_callback', 'phone_pin') then
    raise exception 'Shelter and rescue claims are verified by email, not by phone'
      using errcode = '23514', hint = 'claim_method_not_allowed';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_request.requester_id and u.email_confirmed_at is not null
      and private.cl04_shelter_email_matches(p_listing, u.email)
    union all
    select 1 from private.organization_claim_verifications v
    where v.access_request_id = p_request.id and v.requester_id = p_request.requester_id
      and v.status = 'verified' and v.channel = 'email'
      and private.cl04_shelter_email_matches(p_listing, v.destination)
  ) then
    raise exception 'The claimant''s email must match the email or website on the listing'
      using errcode = '23514', hint = 'claim_email_mismatch';
  end if;
end $$;

-- As 20261209100000, plus the shelter and rescue check.
create or replace function private.cl04_approve_claim(
  p_request_id uuid,
  p_actor uuid,
  p_verification_method text,
  p_note text default null,
  p_existing_organization_id uuid default null,
  p_verification_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.organization_access_requests;
  v_listing public.organization_directory_listings;
  v_org uuid;
begin
  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.directory_listing_id is not null for update;
  if not found then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim is already %', v_req.status using errcode = '23514', hint = 'already_decided';
  end if;
  if p_verification_method is null then
    raise exception 'Record how the claimant was verified' using errcode = '22023';
  end if;
  select * into v_listing from public.organization_directory_listings where id = v_req.directory_listing_id for update;
  if v_listing.listing_status not in ('unclaimed', 'claim_pending') then
    raise exception 'This listing is %', v_listing.listing_status using errcode = '23514',
      hint = case when v_listing.listing_status = 'claimed' then 'already_claimed' else 'listing_unavailable' end;
  end if;

  if v_listing.organization_type_code in ('shelter', 'rescue')
     or exists (select 1 from public.organizations o
                where o.id = p_existing_organization_id and o.organization_type_code in ('shelter', 'rescue')) then
    perform private.cl04_assert_shelter_claim(v_req, v_listing, p_verification_method);
  end if;

  if p_existing_organization_id is not null then
    select o.id into v_org from public.organizations o where o.id = p_existing_organization_id;
    if v_org is null then
      raise exception 'Organization not found' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.organization_directory_listings l where l.organization_id = v_org) then
      raise exception 'That organization already has a listing' using errcode = '23514', hint = 'organization_already_listed';
    end if;
  else
    insert into public.organizations(created_by, organization_type, organization_type_code, public_name, website_url,
                                     public_phone, public_email, status, is_demo)
    values (v_req.requester_id,
            (case v_listing.organization_type_code when 'shelter' then 'shelter' when 'rescue' then 'rescue'
                  else 'pet_business' end)::public.organization_type,
            v_listing.organization_type_code, v_listing.display_name, v_listing.website_url, v_listing.public_phone,
            v_listing.public_email, 'draft', v_listing.is_demo)
    returning id into v_org;
    if v_listing.city is not null or v_listing.street_address_1 is not null then
      insert into public.organization_locations(organization_id, location_type, street_address_1, city, state_province,
                                                postal_code, country_code, latitude, longitude, phone, is_primary,
                                                is_demo, created_by)
      values (v_org, 'physical', v_listing.street_address_1, v_listing.city, v_listing.state_province,
              v_listing.postal_code, v_listing.country_code, v_listing.latitude, v_listing.longitude,
              v_listing.public_phone, true, v_listing.is_demo, v_req.requester_id);
    end if;
    if v_listing.category_code is not null then
      insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
      select v_org, c.id, true, p_actor from public.partner_categories c where c.code = v_listing.category_code;
    end if;
  end if;

  insert into public.organization_memberships(organization_id, user_id, role, status)
  values (v_org, v_req.requester_id, 'owner', 'active')
  on conflict (organization_id, user_id) do update set role = 'owner', status = 'active';

  update public.organization_access_requests
  set status = 'approved', reviewed_by = p_actor, reviewed_at = now(), verification_method = p_verification_method,
      resolution_reason = nullif(btrim(p_note), '')
  where id = v_req.id;
  update public.organization_access_requests
  set status = 'superseded', reviewed_by = p_actor, reviewed_at = now(), resolution_reason = 'Another claim was approved'
  where directory_listing_id = v_listing.id and status = 'pending' and id <> v_req.id;
  update public.organization_directory_listings
  set listing_status = 'claimed', organization_id = v_org
  where id = v_listing.id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (coalesce(p_actor, v_req.requester_id), 'organization_claim.approve', 'organization_directory_listing', v_listing.id, 'success',
          jsonb_strip_nulls(jsonb_build_object(
            'request_id', v_req.id, 'organization_id', v_org, 'claimant_id', v_req.requester_id,
            'verification_method', p_verification_method,
            'linked_existing', p_existing_organization_id is not null,
            'decided_by', case when p_actor is null then 'pin' else 'administrator' end,
            'verification_id', p_verification_id)));
  return v_org;
end $$;

revoke all on function
  private.cl04_shelter_email_matches(public.organization_directory_listings, text),
  private.cl04_assert_shelter_claim(public.organization_access_requests, public.organization_directory_listings, text),
  private.cl04_approve_claim(uuid, uuid, text, text, uuid, uuid)
  from public, anon, authenticated;

-- R5 CB9 (#442), contract docs/data/ORGANIZATION-DIRECTORY-CL-04.md (approved
-- on #400 with P-CL04-1: a domain match still needs administrator review, no
-- automatic approval; P-CL04-2: a claimed organization starts as `draft`).
--
-- Directory listings for businesses that have NOT joined, and verified
-- ownership claims on them. A listing is never an organization: the
-- organization is created (or an existing one linked) only when a platform
-- administrator approves a claim, so "active organization" keeps its meaning
-- and marketplace, offers, RLS and partner badges are untouched.
--
-- Synthetic data only: no production listing source is approved (P-CL04-3),
-- so nothing here loads listings; administrators curate them by hand.
--
-- Not built here: the `p_community_id` filter of public_directory_listings
-- waits for CL-05 community programs (added as a defaulted parameter then).

-------------------------------------------------------------------------------
-- 1. Listings
-------------------------------------------------------------------------------
create table public.organization_directory_listings (
  id uuid primary key default gen_random_uuid(),
  listing_status text not null default 'unclaimed'
    check (listing_status in ('unclaimed', 'claim_pending', 'claimed', 'suppressed', 'merged')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 200),
  organization_type_code text not null references public.organization_types(code),
  category_code text references public.partner_categories(code),
  website_url text check (website_url is null or website_url ~* '^https?://'),
  public_phone text check (public_phone is null or char_length(public_phone) <= 40),
  street_address_1 text,
  city text,
  state_province text,
  postal_code text,
  country_code char(2) not null default 'US',
  latitude numeric(9,6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9,6) check (longitude is null or longitude between -180 and 180),
  normalized_name text generated always as (
    btrim(regexp_replace(lower(display_name), '[^a-z0-9]+', ' ', 'g'))
  ) stored,
  source_system_id uuid not null references public.source_systems(id),
  source_reference text,
  import_job_id uuid references public.import_jobs(id),
  provenance_code text not null references public.provenance_types(code),
  source_observed_at timestamptz,
  organization_id uuid references public.organizations(id),
  merged_into_listing_id uuid references public.organization_directory_listings(id),
  status_reason text,
  is_demo boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint directory_listing_claimed_has_org check ((listing_status = 'claimed') <= (organization_id is not null)),
  constraint directory_listing_merge_target check ((listing_status = 'merged') = (merged_into_listing_id is not null)),
  constraint directory_listing_not_self_merged check (merged_into_listing_id is distinct from id)
);
create unique index organization_directory_listings_org_unique
  on public.organization_directory_listings(organization_id) where organization_id is not null;
create unique index organization_directory_listings_name_postal_unique
  on public.organization_directory_listings(normalized_name, coalesce(postal_code, ''))
  where listing_status not in ('merged', 'suppressed');
create unique index organization_directory_listings_source_unique
  on public.organization_directory_listings(source_system_id, source_reference) where source_reference is not null;
create index organization_directory_listings_city_idx
  on public.organization_directory_listings(lower(city), listing_status);

create trigger organization_directory_listings_touch before update on public.organization_directory_listings
  for each row execute function private.touch();

-- Clients never write listings; administrators read every row (suppressed
-- included). Everyone else reads through public_directory_listings.
alter table public.organization_directory_listings enable row level security;
create policy directory_listings_admin_read on public.organization_directory_listings
  for select to authenticated using (private.is_platform_admin());
revoke all on public.organization_directory_listings from anon, authenticated;
grant select on public.organization_directory_listings to authenticated;

-------------------------------------------------------------------------------
-- 2. Claims: organization_access_requests learns listings
-------------------------------------------------------------------------------
alter table public.organization_access_requests
  alter column organization_id drop not null,
  add column directory_listing_id uuid references public.organization_directory_listings(id),
  add column claimant_role_title text check (claimant_role_title is null or char_length(btrim(claimant_role_title)) between 1 and 120),
  add column verification_method text check (verification_method is null or verification_method in
    ('business_email_domain', 'phone_callback', 'document_review', 'platform_known'));
alter table public.organization_access_requests add constraint organization_access_request_target check (
  (request_type = 'membership' and organization_id is not null and directory_listing_id is null)
  or (request_type = 'ownership_claim' and (organization_id is null) <> (directory_listing_id is null))
);
create unique index organization_access_listing_pending_unique
  on public.organization_access_requests(directory_listing_id, requester_id)
  where status = 'pending' and directory_listing_id is not null;
create index organization_access_listing_idx
  on public.organization_access_requests(directory_listing_id, status) where directory_listing_id is not null;

-- Listing claims are written only through the RPCs below, which keep the
-- listing status in step. Existing organization requests keep their direct
-- client paths (partner onboarding inserts them).
drop policy access_request_requester_add on public.organization_access_requests;
create policy access_request_requester_add on public.organization_access_requests
  for insert to authenticated
  with check (requester_id = (select auth.uid()) and status = 'pending' and reviewed_by is null
              and reviewed_at is null and directory_listing_id is null and verification_method is null);
drop policy access_request_requester_withdraw on public.organization_access_requests;
create policy access_request_requester_withdraw on public.organization_access_requests
  for update to authenticated
  using (requester_id = (select auth.uid()) and status = 'pending' and directory_listing_id is null)
  with check (requester_id = (select auth.uid()) and status = 'withdrawn' and reviewed_by is null
              and reviewed_at is null and directory_listing_id is null);

-- The review audit trigger now names the listing too.
create or replace function private.capture_organization_review_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'organization_access_requests' then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (
      (select auth.uid()), 'organization_access_request', tg_table_name, new.id, new.status,
      jsonb_strip_nulls(jsonb_build_object('organization_id', new.organization_id, 'request_type', new.request_type,
                                           'directory_listing_id', new.directory_listing_id,
                                           'verification_method', new.verification_method))
    );
  else
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (
      (select auth.uid()), 'organization_duplicate_review', tg_table_name, new.id, new.status,
      jsonb_build_object('primary_organization_id', new.primary_organization_id, 'possible_duplicate_organization_id', new.possible_duplicate_organization_id)
    );
  end if;
  return new;
end $$;

-------------------------------------------------------------------------------
-- 3. Claim evidence (administrators only) and its private bucket
-------------------------------------------------------------------------------
create table private.organization_claim_evidence (
  id uuid primary key default gen_random_uuid(),
  access_request_id uuid not null references public.organization_access_requests(id) on delete cascade,
  evidence_kind text not null check (evidence_kind in
    ('business_license', 'tax_document', 'utility_bill', 'business_email', 'website_admin', 'other')),
  storage_path text not null,
  notes text check (notes is null or char_length(notes) <= 2000),
  submitted_by uuid not null references public.profiles(id),
  submitted_at timestamptz not null default now()
);
create index organization_claim_evidence_request_idx on private.organization_claim_evidence(access_request_id);
revoke all on private.organization_claim_evidence from public, anon, authenticated;

-- Claimants upload into their own folder; nobody but administrators reads.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('organization-claim-evidence', 'organization-claim-evidence', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy claim_evidence_own_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'organization-claim-evidence'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy claim_evidence_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'organization-claim-evidence' and private.is_platform_admin());

-------------------------------------------------------------------------------
-- 4. Helpers
-------------------------------------------------------------------------------
create function private.cl04_require_admin() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.is_platform_admin() then
    raise exception 'Platform administrators only' using errcode = '42501';
  end if;
  return v_uid;
end $$;
revoke all on function private.cl04_require_admin() from public, anon, authenticated;

-- After a claim leaves `pending`, an unclaimed listing goes back to
-- `unclaimed` when no other claim is pending.
create function private.cl04_settle_listing(p_listing_id uuid) returns void
language sql set search_path = '' as $$
  update public.organization_directory_listings l
  set listing_status = case when exists (select 1 from public.organization_access_requests r
                                         where r.directory_listing_id = l.id and r.status = 'pending')
                            then 'claim_pending' else 'unclaimed' end
  where l.id = p_listing_id and l.listing_status in ('unclaimed', 'claim_pending')
$$;
revoke all on function private.cl04_settle_listing(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 5. Public read
-------------------------------------------------------------------------------
create function public.public_directory_listings(
  p_query text default null,
  p_city text default null,
  p_postal_code text default null,
  p_category text default null,
  p_limit integer default 50
)
returns table(listing_id uuid, display_name text, category text, city text, state_province text, postal_code text,
              website_url text, public_phone text, listing_status text, organization_id uuid, is_participating boolean)
language sql stable security definer set search_path = '' as $$
  select l.id, l.display_name, c.label, l.city, l.state_province, l.postal_code, l.website_url, l.public_phone,
         l.listing_status,
         case when l.listing_status = 'claimed' then l.organization_id end,
         coalesce(l.listing_status = 'claimed' and o.status = 'active', false)
  from public.organization_directory_listings l
  left join public.partner_categories c on c.code = l.category_code
  left join public.organizations o on o.id = l.organization_id
  where l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
    and l.is_demo = false
    and (p_query is null or l.normalized_name like '%' || btrim(regexp_replace(lower(p_query), '[^a-z0-9]+', ' ', 'g')) || '%')
    and (p_city is null or lower(l.city) = lower(btrim(p_city)))
    and (p_postal_code is null or l.postal_code = btrim(p_postal_code))
    and (p_category is null or l.category_code = p_category or lower(c.label) = lower(p_category))
  order by l.display_name, l.id
  limit greatest(1, least(coalesce(p_limit, 50), 100))
$$;
revoke all on function public.public_directory_listings(text, text, text, text, integer) from public;
grant execute on function public.public_directory_listings(text, text, text, text, integer) to anon, authenticated;

-------------------------------------------------------------------------------
-- 6. Claimant
-------------------------------------------------------------------------------
create function public.submit_organization_claim(p_listing_id uuid, p_role_title text, p_message text default null)
returns table(request_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_listing public.organization_directory_listings;
  v_existing uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Sign in to claim a business' using errcode = '42501';
  end if;
  if p_role_title is null or char_length(btrim(p_role_title)) not between 1 and 120 then
    raise exception 'Tell us your role at the business' using errcode = '22023';
  end if;
  if p_message is not null and char_length(p_message) > 2000 then
    raise exception 'Message is too long' using errcode = '22023';
  end if;

  select * into v_listing from public.organization_directory_listings where id = p_listing_id for update;
  if not found or v_listing.listing_status in ('suppressed', 'merged') then
    raise exception 'This listing is not available' using errcode = '23514', hint = 'listing_unavailable';
  end if;
  if v_listing.listing_status = 'claimed' then
    raise exception 'This business is already managed. Ask its team for access'
      using errcode = '23514', hint = 'already_claimed';
  end if;

  select r.id into v_existing from public.organization_access_requests r
  where r.directory_listing_id = p_listing_id and r.requester_id = v_uid and r.status = 'pending';
  if v_existing is not null then
    return query select v_existing, false;
    return;
  end if;

  insert into public.organization_access_requests(directory_listing_id, requester_id, request_type, reason, claimant_role_title,
                                                  requester_snapshot)
  values (p_listing_id, v_uid, 'ownership_claim', nullif(btrim(p_message), ''), btrim(p_role_title),
          jsonb_build_object('listing_display_name', v_listing.display_name))
  returning id into v_id;
  update public.organization_directory_listings set listing_status = 'claim_pending' where id = p_listing_id;
  return query select v_id, true;
end $$;
revoke all on function public.submit_organization_claim(uuid, text, text) from public, anon;
grant execute on function public.submit_organization_claim(uuid, text, text) to authenticated;

create function public.attach_claim_evidence(p_request_id uuid, p_evidence_kind text, p_storage_path text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.organization_access_requests r
    where r.id = p_request_id and r.requester_id = v_uid and r.directory_listing_id is not null and r.status = 'pending'
  ) then
    raise exception 'Claim not found or not open' using errcode = '42501';
  end if;
  if p_storage_path is null or p_storage_path !~ ('^' || v_uid::text || '/[A-Za-z0-9][A-Za-z0-9._-]*$') then
    raise exception 'Upload the file to your own claim folder first' using errcode = '22023';
  end if;
  insert into private.organization_claim_evidence(access_request_id, evidence_kind, storage_path, submitted_by)
  values (p_request_id, p_evidence_kind, p_storage_path, v_uid)
  returning id into v_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization_claim.attach_evidence', 'organization_access_request', p_request_id, 'success',
          jsonb_build_object('evidence_id', v_id, 'evidence_kind', p_evidence_kind));
  return v_id;
end $$;
revoke all on function public.attach_claim_evidence(uuid, text, text) from public, anon;
grant execute on function public.attach_claim_evidence(uuid, text, text) to authenticated;

create function public.withdraw_organization_claim(p_request_id uuid)
returns table(request_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_req public.organization_access_requests;
begin
  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.requester_id = v_uid and r.directory_listing_id is not null for update;
  if v_uid is null or not found then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  if v_req.status = 'withdrawn' then
    return query select v_req.id, false;
    return;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim has already been decided' using errcode = '23514', hint = 'already_decided';
  end if;
  perform 1 from public.organization_directory_listings where id = v_req.directory_listing_id for update;
  update public.organization_access_requests set status = 'withdrawn' where id = v_req.id;
  perform private.cl04_settle_listing(v_req.directory_listing_id);
  return query select v_req.id, true;
end $$;
revoke all on function public.withdraw_organization_claim(uuid) from public, anon;
grant execute on function public.withdraw_organization_claim(uuid) to authenticated;

-- Administrators read a claim's evidence (the files stay in the private
-- bucket; the admin client downloads them under claim_evidence_admin_read).
create function public.claim_evidence_for_review(p_request_id uuid)
returns table(evidence_id uuid, evidence_kind text, storage_path text, notes text, submitted_by uuid, submitted_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.cl04_require_admin();
  return query
  select e.id, e.evidence_kind, e.storage_path, e.notes, e.submitted_by, e.submitted_at
  from private.organization_claim_evidence e
  where e.access_request_id = p_request_id
  order by e.submitted_at, e.id;
end $$;
revoke all on function public.claim_evidence_for_review(uuid) from public, anon;
grant execute on function public.claim_evidence_for_review(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 7. Administrator: review
-------------------------------------------------------------------------------
create function public.review_organization_claim(
  p_request_id uuid,
  p_decision text,
  p_verification_method text default null,
  p_note text default null,
  p_existing_organization_id uuid default null
)
returns table(request_id uuid, status text, organization_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_req public.organization_access_requests;
  v_listing public.organization_directory_listings;
  v_target text;
  v_org uuid;
begin
  if p_decision not in ('approve', 'decline') then
    raise exception 'Decision must be approve or decline' using errcode = '22023';
  end if;
  v_target := case p_decision when 'approve' then 'approved' else 'declined' end;

  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.directory_listing_id is not null for update;
  if not found then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  if v_req.requester_id = v_uid then
    raise exception 'You cannot review your own claim' using errcode = '42501';
  end if;
  select * into v_listing from public.organization_directory_listings where id = v_req.directory_listing_id for update;

  if v_req.status = v_target then
    return query select v_req.id, v_req.status, v_listing.organization_id, false;
    return;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim is already %', v_req.status using errcode = '23514', hint = 'already_decided';
  end if;

  if p_decision = 'decline' then
    if p_note is null or btrim(p_note) = '' then
      raise exception 'Say why the claim is declined' using errcode = '22023';
    end if;
    update public.organization_access_requests
    set status = 'declined', reviewed_by = v_uid, reviewed_at = now(), resolution_reason = btrim(p_note),
        verification_method = p_verification_method
    where id = v_req.id;
    perform private.cl04_settle_listing(v_listing.id);
    return query select v_req.id, 'declined'::text, null::uuid, true;
    return;
  end if;

  -- approve
  if p_verification_method is null then
    raise exception 'Record how the claimant was verified' using errcode = '22023';
  end if;
  if v_listing.listing_status not in ('unclaimed', 'claim_pending') then
    raise exception 'This listing is %', v_listing.listing_status using errcode = '23514',
      hint = case when v_listing.listing_status = 'claimed' then 'already_claimed' else 'listing_unavailable' end;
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
                                     public_phone, status, is_demo)
    values (v_req.requester_id,
            (case v_listing.organization_type_code when 'shelter' then 'shelter' when 'rescue' then 'rescue'
                  else 'pet_business' end)::public.organization_type,
            v_listing.organization_type_code, v_listing.display_name, v_listing.website_url, v_listing.public_phone,
            'draft', v_listing.is_demo)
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
      select v_org, c.id, true, v_uid from public.partner_categories c where c.code = v_listing.category_code;
    end if;
  end if;

  insert into public.organization_memberships(organization_id, user_id, role, status)
  values (v_org, v_req.requester_id, 'owner', 'active')
  on conflict (organization_id, user_id) do update set role = 'owner', status = 'active';

  update public.organization_access_requests
  set status = 'approved', reviewed_by = v_uid, reviewed_at = now(), verification_method = p_verification_method,
      resolution_reason = nullif(btrim(p_note), '')
  where id = v_req.id;
  update public.organization_access_requests
  set status = 'superseded', reviewed_by = v_uid, reviewed_at = now(), resolution_reason = 'Another claim was approved'
  where directory_listing_id = v_listing.id and status = 'pending' and id <> v_req.id;
  update public.organization_directory_listings
  set listing_status = 'claimed', organization_id = v_org
  where id = v_listing.id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'organization_claim.approve', 'organization_directory_listing', v_listing.id, 'success',
          jsonb_build_object('request_id', v_req.id, 'organization_id', v_org, 'claimant_id', v_req.requester_id,
                             'verification_method', p_verification_method,
                             'linked_existing', p_existing_organization_id is not null));
  return query select v_req.id, 'approved'::text, v_org, true;
end $$;
revoke all on function public.review_organization_claim(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.review_organization_claim(uuid, text, text, text, uuid) to authenticated;

-------------------------------------------------------------------------------
-- 8. Administrator: curation
-------------------------------------------------------------------------------
-- p_listing keys: id (to update), display_name, organization_type_code,
-- category_code, website_url, public_phone, street_address_1, city,
-- state_province, postal_code, country_code, latitude, longitude,
-- source_system (code, default manual), source_reference, provenance_code
-- (default platform_admin), source_observed_at, is_demo. Status and the linked
-- organization change only through the claim and status RPCs.
create function public.upsert_directory_listing(p_listing jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_id uuid := nullif(p_listing->>'id', '')::uuid;
  v_source uuid;
begin
  if jsonb_typeof(p_listing) is distinct from 'object' then
    raise exception 'Listing must be a JSON object' using errcode = '22023';
  end if;
  select s.id into v_source from public.source_systems s where s.code = coalesce(nullif(p_listing->>'source_system', ''), 'manual');
  if v_source is null then
    raise exception 'Unknown source system' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.organization_directory_listings(
      display_name, organization_type_code, category_code, website_url, public_phone, street_address_1, city,
      state_province, postal_code, country_code, latitude, longitude, source_system_id, source_reference,
      provenance_code, source_observed_at, is_demo, created_by)
    values (
      btrim(p_listing->>'display_name'), p_listing->>'organization_type_code', nullif(p_listing->>'category_code', ''),
      nullif(btrim(p_listing->>'website_url'), ''), nullif(btrim(p_listing->>'public_phone'), ''),
      nullif(btrim(p_listing->>'street_address_1'), ''), nullif(btrim(p_listing->>'city'), ''),
      nullif(btrim(p_listing->>'state_province'), ''), nullif(btrim(p_listing->>'postal_code'), ''),
      coalesce(nullif(p_listing->>'country_code', ''), 'US'), (p_listing->>'latitude')::numeric,
      (p_listing->>'longitude')::numeric, v_source, nullif(btrim(p_listing->>'source_reference'), ''),
      coalesce(nullif(p_listing->>'provenance_code', ''), 'platform_admin'),
      (p_listing->>'source_observed_at')::timestamptz, coalesce((p_listing->>'is_demo')::boolean, false), v_uid)
    returning id into v_id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'directory_listing.create', 'organization_directory_listing', v_id, 'success', '{}'::jsonb);
  else
    update public.organization_directory_listings set
      display_name = coalesce(btrim(p_listing->>'display_name'), display_name),
      organization_type_code = coalesce(p_listing->>'organization_type_code', organization_type_code),
      category_code = case when p_listing ? 'category_code' then nullif(p_listing->>'category_code', '') else category_code end,
      website_url = case when p_listing ? 'website_url' then nullif(btrim(p_listing->>'website_url'), '') else website_url end,
      public_phone = case when p_listing ? 'public_phone' then nullif(btrim(p_listing->>'public_phone'), '') else public_phone end,
      street_address_1 = case when p_listing ? 'street_address_1' then nullif(btrim(p_listing->>'street_address_1'), '') else street_address_1 end,
      city = case when p_listing ? 'city' then nullif(btrim(p_listing->>'city'), '') else city end,
      state_province = case when p_listing ? 'state_province' then nullif(btrim(p_listing->>'state_province'), '') else state_province end,
      postal_code = case when p_listing ? 'postal_code' then nullif(btrim(p_listing->>'postal_code'), '') else postal_code end,
      latitude = case when p_listing ? 'latitude' then (p_listing->>'latitude')::numeric else latitude end,
      longitude = case when p_listing ? 'longitude' then (p_listing->>'longitude')::numeric else longitude end,
      source_observed_at = case when p_listing ? 'source_observed_at' then (p_listing->>'source_observed_at')::timestamptz else source_observed_at end
    where id = v_id;
    if not found then
      raise exception 'Listing not found' using errcode = 'P0002';
    end if;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'directory_listing.update', 'organization_directory_listing', v_id, 'success',
            jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p_listing) k where k <> 'id')));
  end if;
  return v_id;
end $$;
revoke all on function public.upsert_directory_listing(jsonb) from public, anon;
grant execute on function public.upsert_directory_listing(jsonb) to authenticated;

-- p_status: suppressed (hide; open claims are declined), merged (needs
-- p_merged_into_listing_id; open claims are declined), visible (undo a
-- suppression: back to claimed or unclaimed).
create function public.set_directory_listing_status(
  p_listing_id uuid,
  p_status text,
  p_reason text,
  p_merged_into_listing_id uuid default null
)
returns table(listing_id uuid, listing_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_listing public.organization_directory_listings;
  v_next text;
begin
  if p_status not in ('suppressed', 'merged', 'visible') then
    raise exception 'Status must be suppressed, merged or visible' using errcode = '22023';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Give a reason' using errcode = '22023';
  end if;
  select * into v_listing from public.organization_directory_listings where id = p_listing_id for update;
  if not found then
    raise exception 'Listing not found' using errcode = 'P0002';
  end if;

  v_next := case p_status
    when 'visible' then case when v_listing.organization_id is not null then 'claimed' else 'unclaimed' end
    else p_status end;
  if p_status = 'visible' and v_listing.listing_status not in ('suppressed') then
    return query select v_listing.id, v_listing.listing_status, false;
    return;
  end if;
  if v_listing.listing_status = v_next and p_status <> 'merged' then
    return query select v_listing.id, v_listing.listing_status, false;
    return;
  end if;
  if p_status = 'merged' then
    if v_listing.listing_status = 'merged' and v_listing.merged_into_listing_id = p_merged_into_listing_id then
      return query select v_listing.id, v_listing.listing_status, false;
      return;
    end if;
    if p_merged_into_listing_id is null or p_merged_into_listing_id = p_listing_id
       or not exists (select 1 from public.organization_directory_listings t
                      where t.id = p_merged_into_listing_id and t.listing_status not in ('merged', 'suppressed')) then
      raise exception 'Merge into a visible listing' using errcode = '22023';
    end if;
    if v_listing.organization_id is not null then
      raise exception 'A claimed listing cannot be merged' using errcode = '23514', hint = 'already_claimed';
    end if;
  end if;

  if p_status in ('suppressed', 'merged') then
    update public.organization_access_requests
    set status = 'declined', reviewed_by = v_uid, reviewed_at = now(), resolution_reason = 'Listing ' || p_status
    where directory_listing_id = p_listing_id and status = 'pending';
  end if;
  update public.organization_directory_listings
  set listing_status = v_next, status_reason = btrim(p_reason),
      merged_into_listing_id = case when p_status = 'merged' then p_merged_into_listing_id end
  where id = p_listing_id;
  if p_status = 'visible' then
    perform private.cl04_settle_listing(p_listing_id);
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'directory_listing.set_status', 'organization_directory_listing', p_listing_id, v_next,
          jsonb_strip_nulls(jsonb_build_object('from', v_listing.listing_status, 'reason', btrim(p_reason),
                                               'merged_into_listing_id', p_merged_into_listing_id)));
  return query select l.id, l.listing_status, true from public.organization_directory_listings l where l.id = p_listing_id;
end $$;
revoke all on function public.set_directory_listing_status(uuid, text, text, uuid) from public, anon;
grant execute on function public.set_directory_listing_status(uuid, text, text, uuid) to authenticated;

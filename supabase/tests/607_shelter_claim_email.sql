-- #607: approving a shelter or rescue claim needs a matching email. Synthetic
-- data; calls go straight to the database, not through the admin screen.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

select ok(not has_function_privilege('authenticated', 'private.cl04_assert_shelter_claim(public.organization_access_requests,public.organization_directory_listings,text)', 'execute')
          and not has_function_privilege('authenticated', 'private.cl04_shelter_email_matches(public.organization_directory_listings,text)', 'execute')
          and not has_function_privilege('authenticated', 'private.cl04_approve_claim(uuid,uuid,text,text,uuid,uuid)', 'execute'),
  'the checks and the approval step are private');

create temp table t_ids(k text primary key, v uuid) on commit drop;
grant all on t_ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t_ids where k = p $$;
create function pg_temp.as_admin() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true) $$;
-- The claimant's account email, then a claim on a listing.
create function pg_temp.email(p text, p_confirmed boolean default true) returns void language sql security definer as $$
  update auth.users set email = p, email_confirmed_at = case when p_confirmed then now() end
  where id = '10000000-0000-0000-0000-000000000001' $$;
create function pg_temp.approve(p_listing text, p_method text, p_org uuid default null) returns text language plpgsql as $$
declare v_req uuid; v_hint text;
begin
  perform set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
  select request_id into v_req from public.submit_organization_claim(pg_temp.id(p_listing), 'Director');
  perform pg_temp.as_admin();
  return (select status from public.review_organization_claim(v_req, 'approve', p_method, 'Checked', p_org));
exception when check_violation then
  get stacked diagnostics v_hint = pg_exception_hint;
  return v_hint;
end $$;

set local role authenticated;
select pg_temp.as_admin();
insert into t_ids select k, public.upsert_directory_listing(j || '{"city":"Royal Oak","state_province":"MI","postal_code":"48067"}') from (values
  ('site',   '{"display_name":"SCE Site Shelter","organization_type_code":"shelter","website_url":"https://www.sce-site.example"}'::jsonb),
  ('gmail',  '{"display_name":"SCE Gmail Rescue","organization_type_code":"rescue","public_email":"sce.rescue@gmail.com"}'),
  ('city',   '{"display_name":"SCE City Shelter","organization_type_code":"shelter","public_email":"animals@sce-city.example"}'),
  ('social', '{"display_name":"SCE Social Rescue","organization_type_code":"rescue","website_url":"https://facebook.com/sce"}'),
  ('none',   '{"display_name":"SCE Bare Shelter","organization_type_code":"shelter"}'),
  ('pin',    '{"display_name":"SCE Code Shelter","organization_type_code":"shelter","public_email":"adopt@sce-code.example"}'),
  ('old',    '{"display_name":"SCE Old Shelter","organization_type_code":"shelter","public_email":"adopt@sce-old.example"}'),
  ('link',   '{"display_name":"SCE Linked Page","organization_type_code":"pet_business"}'),
  ('shop',   '{"display_name":"SCE Shop","organization_type_code":"pet_business"}')) x(k, j);

-- Refused, whatever method the reviewer records.
select pg_temp.email('someone@gmail.com');
select is(pg_temp.approve('site', m), 'claim_email_mismatch', 'an unrelated email is refused: ' || m)
from unnest(array['business_email_domain', 'document_review', 'platform_known', 'email_pin']) m;
select is(pg_temp.approve('gmail', 'document_review'), 'claim_email_mismatch', 'the same free mail provider is not a match');
select is(pg_temp.approve('none', 'document_review'), 'claim_email_mismatch', 'a listing with no email or website cannot be matched');
select pg_temp.email('sce@facebook.com');
select is(pg_temp.approve('social', 'document_review'), 'claim_email_mismatch', 'a shared website is not the shelter''s own domain');
select pg_temp.email('jo@sce-site.example.attacker.example');
select is(pg_temp.approve('site', 'document_review'), 'claim_email_mismatch', 'a longer domain is not the same domain');
select pg_temp.email('jo@sce-site.example', false);
select is(pg_temp.approve('site', 'document_review'), 'claim_email_mismatch', 'an unconfirmed email proves nothing');
select pg_temp.email('jo@sce-site.example');
select is(pg_temp.approve('site', m), 'claim_method_not_allowed', 'phone is refused even when the email matches: ' || m)
from unnest(array['phone_callback', 'phone_pin']) m;
reset role;
select is((select count(*)::integer from public.organization_directory_listings l join t_ids t on t.v = l.id
           where l.organization_id is not null), 0, 'a refusal creates no organization');

-- Approved.
set local role authenticated;
select is(pg_temp.approve('site', 'business_email_domain'), 'approved', 'an email on the shelter''s website domain');
select pg_temp.email('SCE.Rescue@gmail.com');
select is(pg_temp.approve('gmail', 'document_review'), 'approved', 'free mail counts when it is the exact listed address');
select pg_temp.email('jo@sce-city.example');
select is(pg_temp.approve('city', 'business_email_domain'), 'approved', 'the same provider as the listed email');

-- A code or link proved for this claim counts as the claimant's email.
select pg_temp.email('someone@gmail.com');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select request_id from public.submit_organization_claim(pg_temp.id('pin'), 'Director');
select is(pg_temp.approve('pin', 'email_pin'), 'claim_email_mismatch', 'saying a code was used is not enough');
reset role;
insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id, status, channel, destination, destination_kind)
select r.id, r.directory_listing_id, r.requester_id, 'cancelled', 'email', 'adopt@sce-code.example', 'listing_email'
from public.organization_access_requests r where r.directory_listing_id = pg_temp.id('pin');
set local role authenticated;
select is(pg_temp.approve('pin', 'email_pin'), 'claim_email_mismatch', 'nor is an unfinished code');
reset role;
insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id, status, channel, destination, destination_kind, verified_at)
select r.id, r.directory_listing_id, r.requester_id, 'verified', 'email', 'adopt@sce-code.example', 'listing_email', now()
from public.organization_access_requests r where r.directory_listing_id = pg_temp.id('pin');
set local role authenticated;
select is(pg_temp.approve('pin', 'email_pin'), 'approved', 'a verified code sent to the listed email');

-- Businesses are unchanged; a business page linked to a shelter is not a way round.
reset role;
insert into public.organizations(id, created_by, public_name, organization_type, organization_type_code, status)
values ('5ce00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000005', 'SCE Existing Shelter', 'shelter', 'shelter', 'active');
set local role authenticated;
select is(pg_temp.approve('link', 'document_review', '5ce00000-0000-4000-8000-000000000001'), 'claim_email_mismatch', 'linking to an existing shelter is checked too');
select is(pg_temp.approve('shop', 'phone_callback'), 'approved', 'a business can still be verified by phone');

-- Approved claims keep their status after the listing's contact changes.
select pg_temp.email('adopt@sce-old.example');
select is(pg_temp.approve('old', 'document_review'), 'approved', 'approved');
select public.upsert_directory_listing(jsonb_build_object('id', pg_temp.id('old'), 'public_email', 'new@sce-new.example'));
select results_eq($$select status, changed from public.review_organization_claim(
    (select id from public.organization_access_requests where directory_listing_id = pg_temp.id('old')), 'approve', 'document_review')$$,
  $$values ('approved'::text, false)$$, 'and stays approved');

select * from finish();
rollback;

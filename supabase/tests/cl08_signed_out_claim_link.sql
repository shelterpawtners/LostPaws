-- CL-08 (#549): claim a listing without an account, by an emailed sign-in
-- link. Synthetic data only; everything is rolled back.
-- Actors: 10..05 platform administrator; 40..01-40..04 created here.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create temp table t_ids(k text primary key, v uuid);
create temp table t_out(k text primary key, request_id uuid, request_status text, verification_state text, changed boolean);
grant all on t_ids, t_out to authenticated, anon;

insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                       raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
   'adopt@cl08haven.test', '', now(), '{}', '{"full_name":"Haven Director","onboarding_type":"shelter"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated',
   'owner@cl08paws.test', '', now(), '{}', '{"full_name":"Paws Owner","onboarding_type":"petbiz"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated',
   'cl08haven@gmail.com', '', now(), '{}', '{"full_name":"Look Alike","onboarding_type":"shelter"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated',
   'staff@cl08haven.test', '', null, '{}', '{"full_name":"Unconfirmed","onboarding_type":"shelter"}', now(), now());

-------------------------------------------------------------------------------
-- 1. Privileges
-------------------------------------------------------------------------------
select ok(has_function_privilege('anon', 'public.claim_email_eligibility(uuid,text)', 'execute'),
  'anyone can check whether an email may claim a listing');
select ok(not has_function_privilege('anon', 'public.claim_listing_with_verified_email(uuid,text,text)', 'execute')
          and has_function_privilege('authenticated', 'public.claim_listing_with_verified_email(uuid,text,text)', 'execute'),
  'only a signed-in person can finish a claim');
select ok(not has_function_privilege('authenticated', 'private.cl08_email_destination_kind(public.organization_directory_listings,text)', 'execute'),
  'the matching helper is private');

-------------------------------------------------------------------------------
-- 2. Listings (administrator curation)
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select k, public.upsert_directory_listing(j || '{"city":"Royal Oak","state_province":"MI"}'::jsonb)
from (values
  ('haven', '{"display_name":"CL08 Animal Haven","organization_type_code":"shelter","street_address_1":"1 Haven Way","postal_code":"48067","website_url":"https://www.cl08haven.test/adopt","public_email":"Adopt@CL08Haven.test"}'::jsonb),
  ('paws', '{"display_name":"CL08 Paws Supply","organization_type_code":"pet_business","street_address_1":"2 Paws Rd","postal_code":"48067","website_url":"https://cl08paws.test"}'),
  ('fb', '{"display_name":"CL08 Rescue Page","organization_type_code":"rescue","street_address_1":"3 Social St","postal_code":"48067","website_url":"https://www.facebook.com/cl08rescue"}'),
  ('demo', '{"display_name":"CL08 Demo Shelter","organization_type_code":"shelter","public_email":"demo@cl08demo.test","is_demo":true}')
) x(k, j);

-------------------------------------------------------------------------------
-- 3. Eligibility before the link is sent (signed out)
-------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select results_eq(
  $$select public.claim_email_eligibility((select v from t_ids where k = l), e) from (values
      ('haven', ' ADOPT@cl08haven.test '),
      ('haven', 'director@cl08haven.test'),
      ('haven', 'director@CL08HAVEN.TEST'),
      ('paws', 'owner@cl08paws.test'),
      ('haven', 'adopt@cl08haven.test.evil.test'),
      ('haven', 'adopt@cl08-haven.test'),
      ('haven', 'adopt@mail.cl08haven.test'),
      ('haven', 'cl08haven@gmail.com'),
      ('haven', 'not an email'),
      ('haven', '.dot@cl08haven.test'),
      ('fb', 'cl08rescue@facebook.com'),
      ('paws', null)) x(l, e)$$,
  $$values ('eligible'::text), ('eligible'), ('eligible'), ('eligible'), ('no_match'), ('no_match'), ('no_match'),
           ('no_match'), ('no_match'), ('no_match'), ('no_match'), ('no_match')$$,
  'only the listed email or a mailbox on the listing''s own website domain is eligible; look-alikes are not');
select is(public.claim_email_eligibility((select v from t_ids where k = 'demo'), 'demo@cl08demo.test'), 'unavailable',
  'demo listings cannot be claimed by link');
select is(public.claim_email_eligibility(gen_random_uuid(), 'adopt@cl08haven.test'), 'unavailable',
  'an unknown listing is unavailable');
select throws_ok(
  $$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), 'Director')$$,
  '42501', null, 'a signed-out visitor cannot finish a claim');

-------------------------------------------------------------------------------
-- 4. Finishing after the link
-------------------------------------------------------------------------------
set local role authenticated;
-- Listed email, link opened a minute ago.
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now() - interval '1 minute')::bigint)))::text, true);
insert into t_out select 'haven', * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), ' Director ');
select ok((select changed and request_status = 'pending' and verification_state = 'verified' from t_out where k = 'haven'),
  'the link verifies the email and submits a pending claim');
insert into t_out select 'haven_again', * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), 'Director');
select ok((select not a.changed and a.request_id = b.request_id from t_out a, t_out b where a.k = 'haven_again' and b.k = 'haven'),
  'opening the link again changes nothing');
select is((select state from public.claim_verification_status((select request_id from t_out where k = 'haven'))), 'verified',
  'the claimant sees their email as verified');
select ok((select 'organization_type' = any(reasons) from public.claim_verification_status((select request_id from t_out where k = 'haven'))),
  'the claimant is told shelters are confirmed by the team');

set local role postgres;
select results_eq(
  $$select r.status, r.request_type, r.claimant_role_title, r.requester_id, r.verification_method, r.reviewed_by
    from public.organization_access_requests r where r.id = (select request_id from t_out where k = 'haven')$$,
  $$values ('pending'::text, 'ownership_claim'::text, 'Director'::text, '40000000-0000-0000-0000-000000000001'::uuid, null::text, null::uuid)$$,
  'the claim waits for an administrator; nothing is approved');
select results_eq(
  $$select v.status, v.channel, v.code_mode, v.destination, v.destination_kind, v.verified_at is not null
    from private.organization_claim_verifications v where v.access_request_id = (select request_id from t_out where k = 'haven')$$,
  $$values ('verified'::text, 'email'::text, 'email_link'::text, 'adopt@cl08haven.test'::text, 'listing_email'::text, true)$$,
  'one verified email-link record names the listed email');
select is((select listing_status from public.organization_directory_listings where id = (select v from t_ids where k = 'haven')),
  'claim_pending', 'the listing shows a pending claim');
select is((select organization_id from public.organization_directory_listings where id = (select v from t_ids where k = 'haven')),
  null, 'no organization is created before approval');
select is((select count(*)::integer from private.audit_events a
           where a.action = 'organization_claim_verification.email_link' and a.actor_id = '40000000-0000-0000-0000-000000000001'),
  1, 'the verified link leaves one audit event');

-- Website-domain mailbox for a business: still waits for an administrator.
set local role authenticated;
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000002', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'email/signup', 'timestamp', extract(epoch from now())::bigint)))::text, true);
insert into t_out select 'paws', * from public.claim_listing_with_verified_email((select v from t_ids where k = 'paws'), 'Owner');
select ok((select changed and request_status = 'pending' from t_out where k = 'paws'),
  'a business mailbox on its own domain can finish a claim');
set local role postgres;
select results_eq(
  $$select v.destination_kind, 'email_link_review' = any(v.manual_reasons), r.status
    from private.organization_claim_verifications v join public.organization_access_requests r on r.id = v.access_request_id
    where r.id = (select request_id from t_out where k = 'paws')$$,
  $$values ('domain_email'::text, true, 'pending'::text)$$,
  'a link-verified business claim is held for review, never approved by the link');

-------------------------------------------------------------------------------
-- 5. What the link cannot do
-------------------------------------------------------------------------------
set local role authenticated;
-- A password session, an old link, or no sign-in method.
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'paws'), 'Director')$$,
  '42501', 'Your sign-in link has expired. Send a new one', 'a password session cannot finish a link claim');
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'magiclink', 'timestamp', extract(epoch from now() - interval '31 minutes')::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'paws'), 'Director')$$,
  '42501', 'Your sign-in link has expired. Send a new one', 'a link opened more than 30 minutes ago has expired');
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'paws'), 'Director')$$,
  '42501', 'Your sign-in link has expired. Send a new one', 'a session without a sign-in method cannot finish a link claim');

-- A fresh link, but the account's email belongs to another listing.
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'magiclink', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'paws'), 'Director')$$,
  '42501', 'This email does not match the listing', 'an email that matches another listing cannot claim this one');

-- Free mail that looks like the shelter.
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000003', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000003', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), 'Director')$$,
  '42501', 'This email does not match the listing', 'a look-alike free-mail address cannot claim');

-- Unconfirmed email.
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000004', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000004', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), 'Director')$$,
  '42501', 'Confirm your email first', 'an unconfirmed email cannot claim');

-- Demo and hidden listings.
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '40000000-0000-0000-0000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'demo'), 'Director')$$,
  '23514', 'This listing is not available', 'a demo listing cannot be claimed by link');

-- Role is required, as for any claim.
select throws_ok($$select * from public.claim_listing_with_verified_email((select v from t_ids where k = 'haven'), ' ')$$,
  '22023', 'Tell us your role at the business', 'a role is required, as for any claim');

-------------------------------------------------------------------------------
-- 6. Administrator view
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select set_config('request.jwt.claims', jsonb_build_object('sub', '10000000-0000-0000-0000-000000000005', 'role', 'authenticated')::text, true);
select results_eq(
  $$select q.queue, q.verification_status, q.channel from public.claim_review_queue() q
    where q.request_id = (select request_id from t_out where k = 'haven')$$,
  $$values ('pending'::text, 'verified'::text, 'email'::text)$$,
  'administrators see the link-verified claim in the review queue');
select results_eq(
  $$select v.code_mode, v.destination from public.claim_verifications_for_review((select request_id from t_out where k = 'haven')) v$$,
  $$values ('email_link'::text, 'adopt@cl08haven.test'::text)$$,
  'administrators see that an email link verified the claim, and to which address');

-- Existing PIN codes keep their modes.
set local role postgres;
select throws_ok($$insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id,
                     status, channel, code_mode) values ((select request_id from t_out where k = 'haven'),
                     (select v from t_ids where k = 'haven'), '40000000-0000-0000-0000-000000000001', 'cancelled', 'email', 'sms_magic')$$,
  '23514', null, 'unknown code modes are still rejected');

select * from finish();
rollback;

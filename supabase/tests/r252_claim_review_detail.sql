-- #252 P2: admin claim review screen reads. Synthetic data only; rolled back.
-- Actors: 10..01 claimant, 10..02 another Guardian, 10..05 platform admin.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select ok(not has_function_privilege('anon', 'public.claim_review_detail(uuid)', 'execute'),
  'anon cannot read claim review details');
select ok(has_function_privilege('authenticated', 'public.claim_review_detail(uuid)', 'execute'),
  'signed-in callers reach the function (it checks for an administrator)');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;
create temp table t_email as select email::text as email from auth.users where id = '10000000-0000-0000-0000-000000000001';
grant select on t_email to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select 'l', public.upsert_directory_listing(
  '{"display_name":"R252 Claim Rescue","organization_type_code":"rescue","city":"Royal Oak","state_province":"MI","postal_code":"48067","public_phone":"+12485550100","website_url":"https://r252-rescue.example"}'::jsonb);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'r', request_id
  from public.submit_organization_claim((select v from t_ids where k = 'l'), 'Volunteer coordinator', 'I run intake.');

select throws_ok($$select * from public.claim_review_detail((select v from t_ids where k = 'r'))$$,
  '42501', 'Platform administrators only', 'the claimant cannot read the review detail');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.claim_review_detail((select v from t_ids where k = 'r'))$$,
  '42501', 'Platform administrators only', 'another Guardian cannot read the review detail');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::int from public.claim_review_queue() where request_id = (select v from t_ids where k = 'r')), 1,
  'the claim is in the administrator queue');
select is((select requester_email from public.claim_review_detail((select v from t_ids where k = 'r'))),
  (select email from t_email),
  'the administrator sees the claimant sign-in email');
select is((select claimant_role_title || ' / ' || message from public.claim_review_detail((select v from t_ids where k = 'r'))),
  'Volunteer coordinator / I run intake.', 'the administrator sees the stated role and message');
select is((select listing_phone || ' ' || listing_website from public.claim_review_detail((select v from t_ids where k = 'r'))),
  '+12485550100 https://r252-rescue.example', 'the administrator sees the listing public contact details');
select is((select count(*)::int from public.claim_review_detail(gen_random_uuid())), 0,
  'an unknown request returns nothing');

select * from finish();
rollback;

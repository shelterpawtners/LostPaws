-- ShelterCARD public pet page (#610 P1b): what anyone can and cannot see.
-- Synthetic, non-demo data; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

set local role postgres;
insert into public.pets(id, created_by, name, species, breed, is_demo) values
  ('3b1b0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'P1b Biscuit', 'dog', 'Weimaraner mix', false),
  ('3b1b0000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001', 'P1b Pepper', 'cat', null, false),
  ('3b1b0000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000001', 'P1b Pending', 'dog', null, false),
  ('3b1b0000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000001', 'P1b Demo', 'dog', null, true);
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at, is_demo) values
  ('3b1b0000-0000-4000-8000-000000000001', 'P1b County Shelter', 'administrator_evidence_review', now() - interval '9 days', false),
  ('3b1b0000-0000-4000-8000-000000000002', 'P1b County Shelter', 'administrator_evidence_review', now() - interval '9 days', false),
  ('3b1b0000-0000-4000-8000-000000000004', 'P1b County Shelter', 'administrator_evidence_review', now() - interval '9 days', true);
create temp table t_ids(k text primary key, v text);
grant all on t_ids to authenticated, anon;
insert into t_ids select 'c1', certificate_code from public.pawsport_certificates where pet_id = '3b1b0000-0000-4000-8000-000000000001';
insert into t_ids select 'c2', certificate_code from public.pawsport_certificates where pet_id = '3b1b0000-0000-4000-8000-000000000002';
insert into t_ids select 'demo', certificate_code from public.pawsport_certificates where pet_id = '3b1b0000-0000-4000-8000-000000000004';

select ok(has_function_privilege('anon', 'public.public_sheltercard(text)', 'execute'), 'anyone can open the public pet page');
select ok(not has_table_privilege('anon', 'public.pawsport_certificates', 'select'),
  'the certificates table itself stays closed to anonymous callers');
select is(pg_get_function_result('public.public_sheltercard(text)'::regprocedure),
  'TABLE(status text, certificate_code text, shelter_name text, issued_on date, pet_name text, species text, breed text, adopted boolean)',
  'the public result carries only these eight fields');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.61"}', true);
select results_eq($$select status, shelter_name, pet_name, species, breed from public.public_sheltercard((select v from t_ids where k = 'c1'))$$,
  $$values ('certified', 'P1b County Shelter', 'P1b Biscuit', 'dog', 'Weimaraner mix')$$, 'a printed code opens the pet card');
select is((select status from public.public_sheltercard(lower(replace((select v from t_ids where k = 'c1'), '-', ' ')))),
  'certified', 'case, spaces and hyphens in a typed code are ignored');
select is((select certificate_code from public.public_sheltercard('3b1b0000-0000-4000-8000-000000000001')),
  (select v from t_ids where k = 'c1'), 'the pet address opens the same card');
select is((select status from public.public_sheltercard('3b1b0000-0000-4000-8000-000000000003')), 'unknown',
  'a pet without a verified adoption looks the same as no pet');
select is((select pet_name from public.public_sheltercard('3b1b0000-0000-4000-8000-000000000003')), null,
  'and its name is not given away');
select is((select status from public.public_sheltercard((select v from t_ids where k = 'demo'))), 'unknown', 'demo cards never verify');
select is((select status from public.public_sheltercard(null)), 'unknown', 'an empty reference is refused quietly');

-- Withdrawn and archived cards give no pet details.
set local role postgres;
update public.pawsport_certificates set status = 'revoked', revoked_at = now(), revoke_reason = 'test'
  where pet_id = '3b1b0000-0000-4000-8000-000000000002';
set local role anon;
select results_eq($$select status, pet_name, species from public.public_sheltercard((select v from t_ids where k = 'c2'))$$,
  $$values ('withdrawn', null::text, null::text)$$, 'a withdrawn card says so and hides the pet');
set local role postgres;
update public.pets set record_status = 'archived' where id = '3b1b0000-0000-4000-8000-000000000001';
set local role anon;
select results_eq($$select status, pet_name from public.public_sheltercard((select v from t_ids where k = 'c1'))$$,
  $$values ('certified', null::text)$$, 'an archived pet keeps its check but not its details');

-- Attempt limit, shared with verify_pawsport_certificate.
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.62"}', true);
select is((select count(*)::integer from generate_series(1, 5) g, lateral public.verify_pawsport_certificate('SC-2222-222' || (g + 1)::text)), 5,
  'five wrong codes on the older check');
select is((select count(*)::integer from generate_series(1, 5) g, lateral public.public_sheltercard('SC-3333-333' || (g + 1)::text)), 5,
  'five more on the pet page');
select throws_ok($$select public.public_sheltercard('3b1b0000-0000-4000-8000-000000000001')$$, 'P0001',
  'Too many incorrect codes. Wait a few minutes and try again.', 'the limit then stops every lookup from that caller');
select set_config('request.headers', '{"x-forwarded-for":"198.51.100.63"}', true);
select is((select status from public.public_sheltercard((select v from t_ids where k = 'c1'))), 'certified', 'other callers are unaffected');

select * from finish();
rollback;

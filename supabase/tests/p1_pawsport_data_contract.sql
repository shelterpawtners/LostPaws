-- PawsPort P1 (#558): access rules for the new objects only (owner direction:
-- lean testing). Synthetic, non-demo data; everything is rolled back.
--   Users (seed): 1 primary, 2 co-Guardian, 7 former Guardian, 3 business,
--   4 issuing shelter owner, 5 platform administrator.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- Privileges
select ok(not has_function_privilege('anon', 'public.pawsport_view(uuid)', 'execute'),
  'anonymous callers cannot run pawsport_view');
select ok(has_function_privilege('anon', 'public.verify_pawsport_certificate(text)', 'execute'),
  'anyone can verify a certificate code');
select ok(not has_function_privilege('anon', 'public.revoke_pawsport_certificate(uuid,text)', 'execute')
          and not has_table_privilege('authenticated', 'public.pawsport_certificates', 'update')
          and not has_table_privilege('authenticated', 'public.pawsport_certificates', 'delete')
          and not has_table_privilege('authenticated', 'public.pet_clinical_encounters', 'insert')
          and not has_table_privilege('authenticated', 'public.pet_profile_details', 'update'),
  'no client writes the new tables directly');
select is((select public from storage.buckets where id = 'pawsport-certificates'), false, 'the QR bucket is private');

-- Fixture: a verified shelter, a non-demo pet with a primary, a co-Guardian
-- and a former Guardian, and a second pet with a primary only.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo, verified_at) values
  ('2f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'P1 County Shelter', 'active', false, now());
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active');
insert into public.pets(id, created_by, name, species, is_demo) values
  ('3f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'P1 Biscuit', 'dog', false),
  ('3f100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'P1 Pepper', 'cat', false);
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, ended_at, end_reason) values
  ('3f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '60 days', null, null),
  ('3f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', now() - interval '30 days', null, null),
  ('3f100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'co_guardian', 'ended', now() - interval '50 days', now() - interval '40 days', 'left'),
  ('3f100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'primary', 'active', now() - interval '10 days', null, null);
insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, verification_status, created_by) values
  ('3f100000-0000-4000-8000-000000000001', 'microchip', '985112004821', 'guardian_entered', 'unverified', '10000000-0000-0000-0000-000000000001');
-- Verified adoptions issue certificates (trigger).
insert into public.pet_adoption_records(pet_id, shelter_name, shelter_organization_id, first_verification_path, verified_at, is_demo) values
  ('3f100000-0000-4000-8000-000000000001', 'P1 County Shelter', '2f100000-0000-4000-8000-000000000001', 'shelter_confirmation', now() - interval '59 days', false),
  ('3f100000-0000-4000-8000-000000000002', 'P1 County Shelter', '2f100000-0000-4000-8000-000000000001', 'administrator_evidence_review', now() - interval '9 days', false);
create temp table t_ids(k text primary key, v text);
grant all on t_ids to authenticated, anon;
insert into t_ids select 'cert1', certificate_code from public.pawsport_certificates where pet_id = '3f100000-0000-4000-8000-000000000001';
insert into t_ids select 'cert1_id', id::text from public.pawsport_certificates where pet_id = '3f100000-0000-4000-8000-000000000001';
insert into t_ids select 'cert2_id', id::text from public.pawsport_certificates where pet_id = '3f100000-0000-4000-8000-000000000002';

select is((select count(*)::integer from public.pawsport_certificates where pet_id::text like '3f100000%'), 2,
  'each verified adoption gets exactly one certificate');
select matches((select v from t_ids where k = 'cert1'), '^SC-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$',
  'the certificate code is SC-XXXX-XXXX from the unambiguous alphabet');
update public.pet_adoption_records set updated_at = now() where pet_id = '3f100000-0000-4000-8000-000000000001';
update public.pet_adoption_records set record_status = 'verified' where pet_id = '3f100000-0000-4000-8000-000000000001';
select is((select count(*)::integer from public.pawsport_certificates where pet_id = '3f100000-0000-4000-8000-000000000001'), 1,
  'touching the record again does not issue a second certificate');

-- Primary Guardian: writes, then the full view.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select lives_ok($$select public.save_pet_profile_details('3f100000-0000-4000-8000-000000000001',
  '{"coat":"Silver grey","good_with_dogs":true,"good_with_cats":false,"city":"Royal Oak","state_province":"MI","postal_code":"48067"}')$$,
  'the primary Guardian saves profile details');
select throws_ok($$select public.save_pet_profile_details('3f100000-0000-4000-8000-000000000001', '{"street_address_1":"1 Main"}')$$,
  '22023', 'Unknown field: street_address_1', 'a street address is never pet data');
select throws_ok($$select public.save_pet_profile_details('3f100000-0000-4000-8000-000000000001', '{"tricks":"sit"}', 0)$$,
  '40001', null, 'a stale revision is refused');
select lives_ok($$select public.save_guardian_pet_preferences('3f100000-0000-4000-8000-000000000001',
  '{"contact_method":"email","offer_interests":["grooming","food"],"event_invites":"nearby"}')$$, 'a Guardian saves their own preferences');
select lives_ok($$select public.save_guardian_private_details('{"street_address_1":"123 Example St","emergency_contact_name":"Sam"}')$$,
  'a Guardian saves their private details');
insert into t_ids select 'visit', visit_id::text from public.save_pet_visit('3f100000-0000-4000-8000-000000000001',
  jsonb_build_object('visit_on', current_date - 5, 'practice_name', 'Example Animal Hospital', 'summary', 'Annual exam',
    'vaccinations', jsonb_build_array(jsonb_build_object('name', 'Bordetella', 'next_due_on', current_date + 10)),
    'care', jsonb_build_array(jsonb_build_object('kind', 'recheck', 'description', 'Hip recheck', 'next_due_on', current_date + 60))));

create temp table t_view as select public.pawsport_view('3f100000-0000-4000-8000-000000000001') as v;
select is((select v ->> 'edition' from t_view), 'certified', 'a verified adoption makes a Shelter Certified PawsPort');
select is((select v #>> '{certification,code}' from t_view), (select v from t_ids where k = 'cert1'), 'the view carries the certificate code');
select is((select v #> '{identity,microchip}' from t_view), '{"last4":"4821","verification_status":"unverified"}'::jsonb,
  'the microchip is masked to its last four characters');
select is((select v -> 'location' from t_view), '{"city":"Royal Oak","state_province":"MI","postal_code":"48067"}'::jsonb,
  'the location is city, state and ZIP only');
select ok((select v::text not like '%123 Example St%' and v::text not like '%Sam%' from t_view),
  'the street address and emergency contact never appear in the view');
select is((select (v #>> '{guardian,emergency_contact_on_file}')::boolean from t_view), true, 'the view says an emergency contact is on file');
select is((select jsonb_array_length(v #> '{visit_log,visits}') from t_view), 1, 'the visit appears in the visit log');
select is((select jsonb_path_query_array(v, '$.visit_log.due_next[*].name') from t_view), '["Bordetella", "Hip recheck"]'::jsonb,
  'due-next items are listed soonest first');
select is((select (v #>> '{visit_log,due_next,0,due_soon}')::boolean from t_view), true, 'an item due within 30 days is due soon');

-- Co-Guardian: reads, sees only their own preferences.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select public.pawsport_view('3f100000-0000-4000-8000-000000000001') #>> '{guardian,preferences,contact_method}'),
  'platform_messages', 'a co-Guardian reads the PawsPort with their own (default) preferences, not the primary''s');
select throws_ok($$select public.save_pet_profile_details('3f100000-0000-4000-8000-000000000001', '{"tricks":"sit"}')$$,
  '42501', null, 'a co-Guardian cannot edit the profile');

-- Refused: former Guardian, business, issuing shelter, anonymous.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select throws_ok($$select public.pawsport_view('3f100000-0000-4000-8000-000000000001')$$, '42501', null, 'a former Guardian is refused');
select throws_ok($$select public.save_pet_visit('3f100000-0000-4000-8000-000000000001', '{"visit_on":"2026-12-01"}')$$,
  '42501', null, 'a former Guardian cannot add a visit');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.pawsport_view('3f100000-0000-4000-8000-000000000001')$$, '42501', null, 'a business is refused');
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_profile_details)
          + (select count(*)::integer from public.guardian_private_details), 0, 'a business reads no visit, profile or private rows');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok($$select public.pawsport_view('3f100000-0000-4000-8000-000000000001')$$, '42501', null, 'the issuing shelter cannot read the PawsPort');
set local role anon;
select throws_ok($$select public.pawsport_view('3f100000-0000-4000-8000-000000000001')$$, '42501', null, 'an anonymous caller is refused');

-- Public verification: four fields, nothing about the Guardian.
select results_eq($$select certified, shelter_name, revoked from public.verify_pawsport_certificate(lower((select v from t_ids where k = 'cert1')))$$,
  $$values (true, 'P1 County Shelter'::text, false)$$, 'anyone verifies a code (any case) and sees certified, shelter and not revoked');
select results_eq($$select certified, shelter_name, issued_on, revoked from public.verify_pawsport_certificate('SC-2222-2222')$$,
  $$values (false, null::text, null::date, null::boolean)$$, 'an unknown code answers not certified and nothing else');

-- Revoke: Guardians and businesses cannot; the issuing shelter and administrators can.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.revoke_pawsport_certificate((select v from t_ids where k = 'cert1_id')::uuid, 'mine')$$,
  '42501', null, 'a Guardian cannot revoke their pet''s certificate');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select lives_ok($$select public.revoke_pawsport_certificate((select v from t_ids where k = 'cert1_id')::uuid, 'Adoption returned')$$,
  'the issuing shelter revokes the certificate');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select changed from public.revoke_pawsport_certificate((select v from t_ids where k = 'cert2_id')::uuid, 'Evidence withdrawn')), true,
  'a platform administrator revokes a certificate');
set local role anon;
select is((select revoked from public.verify_pawsport_certificate((select v from t_ids where k = 'cert1'))), true,
  'verification shows a revoked certificate as revoked');

select * from finish();
rollback;

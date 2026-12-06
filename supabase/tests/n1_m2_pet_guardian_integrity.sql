-- N1 M2 candidate (#253): Pet and Guardian integrity prerequisites.
-- Every legitimate path is exercised next to the refused direct client write.
-- Synthetic data only; everything is rolled back.
-- DB-1 B (#253) superseded three packet-boundary checks here on purpose:
-- direct client pet inserts are now revoked (onboarding creates pets), the
-- active-Guardian predicate is used by policies (so clients may execute it),
-- and life status now exists on pets. One open primary per pet is enforced, so
-- the administrator fixture uses its own pet.
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

set local role postgres;
-- Demo Pet A (30..01) belongs to Guardian A (10..01) as active primary.
-- A legacy row with a blank name, written by the server, must not block edits.
insert into public.pets(id, created_by, name, species, is_demo)
values ('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Legacy', 'dog', false);
insert into public.pets(id, created_by, name, species, is_demo)
values ('6a000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000005', 'Admin fixture', 'dog', false);
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active'),
  ('6a000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000005', 'primary', 'active');
alter table public.pets disable trigger pets_n1_system_fields;
update public.pets set name = '' where id = '6a000000-0000-4000-8000-000000000001';
alter table public.pets enable trigger pets_n1_system_fields;
create temporary table n1_ids(name text primary key, id uuid, token text) on commit drop;
grant select, insert, update on n1_ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

-- Passport basics keep working ----------------------------------------------------------
select lives_ok($$update public.pets set name = 'Demo Pet A', species = 'dog', breed = 'Mixed', birth_date = '2020-01-01',
    altered_status = 'neutered' where id = '30000000-0000-0000-0000-000000000001'$$,
  'the Passport basics edit (exact fields the app sends) still works');
select lives_ok($$update public.pets set weight_minor = 220, weight_unit = 'lb' where id = '30000000-0000-0000-0000-000000000001'$$,
  'the Passport weight edit still works');
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000001' and breed = 'Mixed' and weight_minor = 220), 1,
  'the Passport edits are stored');
select lives_ok($$update public.pets set weight_minor = 100 where id = '6a000000-0000-4000-8000-000000000001'$$,
  'a legacy blank name does not block an unrelated edit');
select throws_ok($$update public.pets set name = '  ' where id = '30000000-0000-0000-0000-000000000001'$$,
  '23514', 'Pet name is required', 'a name being set cannot be blank');
select throws_ok($$update public.pets set species = '' where id = '30000000-0000-0000-0000-000000000001'$$,
  '23514', 'Pet species is required', 'a species being set cannot be blank');

-- Pet system fields are server-owned for direct client writes ---------------------------
select throws_ok($$update public.pets set shelter_confirmed_at = now() where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'a Guardian cannot mark a pet shelter-confirmed');
select throws_ok($$update public.pets set adopted_self_reported = true where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'the adoption self-report flag is set only by the request RPC');
select throws_ok($$update public.pets set is_demo = false where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'a Guardian cannot change demo state');
select throws_ok($$update public.pets set created_by = '10000000-0000-0000-0000-000000000002' where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'pet provenance (creator) is immutable for clients');
select throws_ok($$update public.pets set onboarding_submission_id = gen_random_uuid() where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'the onboarding reference is server-owned');
select throws_ok($$update public.pets set primary_photo_path = 'x/y.jpg' where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'the primary photo is set only by the media RPCs');
select throws_ok($$update public.pets set photo_path = 'x/y.jpg' where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server', 'the legacy photo path is server-owned');
select throws_ok($$insert into public.pets(id, created_by, name, species) values ('6a000000-0000-4000-8000-000000000002',
    '10000000-0000-0000-0000-000000000001', 'New pet', 'cat')$$,
  '42501', null, 'a direct client pet insert is refused (DB-1 B: onboarding creates pets)');
select throws_ok($$insert into public.pets(created_by, name, species, adopted_self_reported) values
    ('10000000-0000-0000-0000-000000000001', 'Claimed', 'cat', true)$$,
  '42501', null, 'a client insert cannot self-report adoption outside the request RPC');
select throws_ok($$insert into public.pets(created_by, name, species, is_demo) values
    ('10000000-0000-0000-0000-000000000001', 'Demo', 'cat', true)$$,
  '42501', null, 'a client insert cannot choose demo state');
set local role postgres;
select throws_ok($$insert into public.pets(created_by, name, species) values ('10000000-0000-0000-0000-000000000001', '', 'cat')$$,
  '23514', 'Pet name is required', 'a new pet needs a name, even from a server-side writer');
set local role authenticated;

-- Guardian onboarding RPC keeps working -----------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select lives_ok($$insert into n1_ids(name, id) values ('onboarded', public.save_guardian_onboarding_pet(
    gen_random_uuid(), 'Biscuit', 'dog', true, 'Huron Valley Humane', 'adopt@example.invalid', null, null, '2024-05-01', 'Biscuit'))$$,
  'Guardian onboarding with an adoption still works');
select ok((select p.adopted_self_reported and p.onboarding_submission_id is not null and p.shelter_confirmed_at is null
           from public.pets p where p.id = (select id from n1_ids where name = 'onboarded')),
  'onboarding sets the server-owned fields, and nothing is shelter-confirmed');
select is((select status::text from public.adoption_verification_requests where pet_id = (select id from n1_ids where name = 'onboarded')),
  'submitted', 'onboarding opens a submitted verification request');

-- Identifiers: the Passport microchip payload works; self-verification does not --------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select lives_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, issuer_manufacturer, provenance_code, created_by)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000001', 'HomeAgain', 'guardian_entered', '10000000-0000-0000-0000-000000000001')$$,
  'the Passport microchip insert (exact payload) still works');
select is((select verification_status from public.pet_identifiers where identifier_value = '985112000000001'), 'unverified',
  'a Guardian-entered identifier is unverified');
select throws_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by, verification_status)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000002', 'guardian_entered', '10000000-0000-0000-0000-000000000001', 'verified')$$,
  '42501', 'Identifier verification and provenance are set by the server', 'a Guardian cannot self-verify an identifier');
select throws_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by, verified_at)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000003', 'guardian_entered', '10000000-0000-0000-0000-000000000001', now())$$,
  '42501', 'Identifier verification and provenance are set by the server', 'a Guardian cannot set a verification time');
select throws_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by, verified_by)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000004', 'guardian_entered', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')$$,
  '42501', 'Identifier verification and provenance are set by the server', 'a Guardian cannot name a verifier');
select throws_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000005', 'shelter_record', '10000000-0000-0000-0000-000000000001')$$,
  '42501', 'Identifier verification and provenance are set by the server', 'a Guardian cannot claim another provenance');
set local role postgres;
select lives_ok($$insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by, verification_status, verified_at, verified_by)
  values ('30000000-0000-0000-0000-000000000001', 'microchip', '985112000000006', 'guardian_entered', '10000000-0000-0000-0000-000000000001', 'verified', now(), '10000000-0000-0000-0000-000000000005')$$,
  'a server-side writer can record a verified identifier');

-- Adoption verification: no self-confirmation; every real path still works ---------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$insert into public.adoption_verification_requests(pet_id, requested_by, shelter_name, status)
  values ('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Self Shelter', 'confirmed')$$,
  '42501', 'A Guardian starts an adoption verification request as a draft; confirmation comes from the shelter or the platform', 'a Guardian cannot create a confirmed request');
select throws_ok($$insert into public.adoption_verification_requests(pet_id, requested_by, shelter_name, status, responder_name)
  values ('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Self Shelter', 'draft', 'Me')$$,
  '42501', 'A Guardian starts an adoption verification request as a draft; confirmation comes from the shelter or the platform', 'a Guardian cannot write the shelter responder fields');
select lives_ok($$with x as (insert into public.adoption_verification_requests(pet_id, requested_by, shelter_name, shelter_phone, contact_consent_at)
  values ('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Draft Shelter', '555-0100', now()) returning id)
  insert into n1_ids(name, id) select 'draft', id from x$$,
  'a Guardian can still start a draft directly (existing policy)');
select lives_ok($$update public.adoption_verification_requests set shelter_email = 'shelter@example.invalid', shelter_contact_name = 'Alex'
  where id = (select id from n1_ids where name = 'draft')$$,
  'a Guardian can still edit the shelter details of a draft');
select throws_ok($$update public.adoption_verification_requests set status = 'confirmed' where id = (select id from n1_ids where name = 'draft')$$,
  '42501', 'Verification status and shelter responses are set by the shelter or the platform', 'a Guardian cannot confirm their own draft');
select throws_ok($$update public.adoption_verification_requests set responded_at = now(), response_adoption_date = '2024-01-01'
  where id = (select id from n1_ids where name = 'draft')$$,
  '42501', 'Verification status and shelter responses are set by the shelter or the platform', 'a Guardian cannot write a shelter response');
select lives_ok($$insert into n1_ids(name, id) values ('request', public.request_adoption_verification(
    '30000000-0000-0000-0000-000000000001', 'Huron Valley Humane', 'Sam', 'verify@example.invalid', null, null, 'Demo Pet A', '2023-03-01'))$$,
  'the Guardian request RPC still works');
select is((select status::text from public.adoption_verification_requests where id = (select id from n1_ids where name = 'request')), 'submitted',
  'the request RPC submits the request');
select is((select adopted_self_reported from public.pets where id = '30000000-0000-0000-0000-000000000001'), true,
  'the request RPC still records the adoption self-report');
set local role postgres;
update n1_ids set token = (select responder_token from public.issue_adoption_verification_token((select id from n1_ids where name = 'request')))
where name = 'request';
select is((select status::text from public.adoption_verification_requests where id = (select id from n1_ids where name = 'request')), 'delivery_pending',
  'the server issues a responder token');
select public.record_adoption_verification_delivery((select id from n1_ids where name = 'request'), true);
set local role anon;
select is(public.respond_to_adoption_verification((select token from n1_ids where name = 'request'), true, '2023-03-01', 'Jordan Shelter', 'Adoption lead', null),
  'confirmed', 'the shelter confirms by token (anonymous responder)');
set local role postgres;
select ok((select shelter_confirmed_at is not null from public.pets where id = '30000000-0000-0000-0000-000000000001'),
  'shelter confirmation still marks the pet shelter-confirmed');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$update public.pets set shelter_confirmed_at = coalesce(shelter_confirmed_at, now())
  where id = '6a000000-0000-4000-8000-000000000003'$$,
  'a platform administrator is not constrained by the guard (administrator-reviewed path)');
set local role postgres;
select ok((select shelter_confirmed_at is not null from public.pets where id = '6a000000-0000-4000-8000-000000000003'),
  'the administrator''s change was actually stored');

-- Shared active-Guardian predicate -------------------------------------------------------------------
select is(private.is_active_guardian('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'), true,
  'an active primary Guardian is recognized');
select is(private.is_active_guardian('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002'), false,
  'another person is not the Guardian');
select throws_ok($$update public.guardianships set ended_at = now()
  where pet_id = '6a000000-0000-4000-8000-000000000001' and guardian_id = '10000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'DB-1 B: a guardianship cannot be ended by date while its status still says active');
update public.guardianships set ended_at = now(), status = 'ended'
where pet_id = '6a000000-0000-4000-8000-000000000001' and guardian_id = '10000000-0000-0000-0000-000000000001';
select is(private.is_active_guardian('6a000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001'), false,
  'an ended guardianship is not active');
select is(private.is_active_guardian('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', array['co_guardian']), false,
  'the relationship filter is respected');
select ok(not has_function_privilege('anon', 'private.is_active_guardian(uuid,uuid,text[])', 'EXECUTE')
      and not has_function_privilege('anon', 'private.n1_guard_pet_system_fields()', 'EXECUTE')
      and not has_function_privilege('authenticated', 'private.n1_guard_adoption_request_state()', 'EXECUTE'),
  'anonymous callers cannot execute the predicate and clients cannot call the guard functions');
select is((select count(*)::integer from information_schema.columns where table_schema = 'public' and table_name = 'pets'
           and column_name ~ '(death|deceased|transition)'), 0,
  'DB-1 B keeps death facts and the compassionate transition off pets (separate tables); only life_status is on pets');

select * from finish();
rollback;

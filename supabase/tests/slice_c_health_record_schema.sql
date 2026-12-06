-- DB-1 slice C (#253): health-record tables, schema only (OD-002 narrowly).
-- Private by default: active Guardians and platform administrators read; nobody else; no client writes.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

set local role postgres;

-- Fixtures: pet P with primary Guardian 1 and co-Guardian 2, a former Guardian 7,
-- an unrelated Guardian 5; a veterinary practice V with member 6; a pet business.
insert into public.pets(id, created_by, name, species) values
  ('3d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Health Pet', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('3d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active'),
  ('3d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active');
insert into public.guardianships(pet_id, guardian_id, relationship, status, ended_at, end_reason) values
  ('3d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'co_guardian', 'ended', now(), 'left');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3d000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'veterinary_provider', 'Slice C Vet', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3d000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.veterinary_practitioners(id, organization_id, display_name, credential) values
  ('3d000000-0000-4000-8000-000000000021', '3d000000-0000-4000-8000-000000000011', 'Dr. Synthetic', 'DVM');

insert into public.pet_clinical_encounters(id, pet_id, encounter_on, reason, veterinary_organization_id, practitioner_id,
  author_kind, author_profile_id, source_kind, provenance_code) values
  ('3d000000-0000-4000-8000-000000000031', '3d000000-0000-4000-8000-000000000001', '2026-11-01', 'Annual visit',
   '3d000000-0000-4000-8000-000000000011', '3d000000-0000-4000-8000-000000000021',
   'guardian', '10000000-0000-0000-0000-000000000001', 'guardian_entered', 'guardian_entered');
insert into public.pet_vaccinations(pet_id, encounter_id, vaccine_name, administered_on, expires_on, author_kind, author_profile_id, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', '3d000000-0000-4000-8000-000000000031', 'Rabies', '2026-11-01', '2029-11-01',
          'guardian', '10000000-0000-0000-0000-000000000001', 'guardian_entered', 'guardian_entered');
insert into public.pet_medications(pet_id, medication_name, route, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Heartworm preventive', 'oral', 'guardian', 'guardian_entered', 'guardian_entered');
insert into public.pet_allergies(pet_id, allergen, severity, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Chicken', 'mild', 'guardian', 'guardian_entered', 'guardian_entered');
insert into public.pet_conditions(pet_id, condition_name, clinical_status, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Arthritis', 'chronic', 'guardian', 'guardian_entered', 'guardian_entered');
insert into public.pet_measurements(pet_id, measurement_kind, value_numeric, unit, measured_at, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'weight', 21.400, 'kg', now(), 'guardian', 'guardian_entered', 'guardian_entered');
insert into public.pet_care_records(pet_id, care_kind, performed_on, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'dental', '2026-10-01', 'guardian', 'guardian_entered', 'guardian_entered');
insert into public.pet_health_documents(pet_id, document_kind, title, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'visit_summary', 'Visit summary', 'guardian', 'guardian_entered', 'guardian_entered');

-- Privilege envelope ------------------------------------------------------------------
select is((select count(*)::integer from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
    and table_name in ('veterinary_practitioners','health_source_connections','health_mapping_versions','health_import_batches',
      'pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies','pet_conditions','pet_measurements',
      'pet_care_records','pet_health_documents')), 0, 'anonymous callers have no privilege on any health table');
select is((select count(*)::integer from information_schema.role_table_grants
  where table_schema = 'public' and grantee = 'authenticated' and privilege_type <> 'SELECT'
    and table_name in ('veterinary_practitioners','health_source_connections','health_mapping_versions','health_import_batches',
      'pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies','pet_conditions','pet_measurements',
      'pet_care_records','pet_health_documents')), 0, 'signed-in clients can only read (no client writes in schema-only slice C)');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('veterinary_practitioners','health_source_connections','health_mapping_versions','health_import_batches',
      'pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies','pet_conditions','pet_measurements',
      'pet_care_records','pet_health_documents') and c.relrowsecurity), 12, 'row-level security is on for all twelve tables');
select is((select count(*)::integer from pg_constraint c
  where c.contype = 'f' and c.confrelid in ('public.pet_clinical_encounters'::regclass, 'public.pet_vaccinations'::regclass,
    'public.pet_medications'::regclass, 'public.pet_allergies'::regclass, 'public.pet_conditions'::regclass,
    'public.pet_measurements'::regclass, 'public.pet_care_records'::regclass, 'public.pet_health_documents'::regclass)
    and c.conrelid not in ('public.pet_clinical_encounters'::regclass, 'public.pet_vaccinations'::regclass,
    'public.pet_medications'::regclass, 'public.pet_conditions'::regclass, 'public.pet_measurements'::regclass,
    'public.pet_care_records'::regclass, 'public.pet_health_documents'::regclass)), 0,
  'nothing outside the health tables (offers, claims, marketing) references clinical records');
select is((select count(*)::integer from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and a.attname = 'author_profile_id' and c.confdeltype = 'n'), 8,
  'deleting an account keeps the records and clears only the author (D-042 (6))');
select is((select count(*)::integer from pg_policies where schemaname = 'public'
  and tablename like 'pet\_%' and tablename in ('pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies',
    'pet_conditions','pet_measurements','pet_care_records','pet_health_documents') and cmd <> 'SELECT'), 0,
  'no write policy exists on clinical records');

-- Shapes ----------------------------------------------------------------------------------
select throws_ok($$insert into public.pet_measurements(pet_id, measurement_kind, value_numeric, unit, measured_at, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'weight', 21, 'celsius', now(), 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '23514', null, 'a weight is in kg or lb');
select throws_ok($$insert into public.pet_allergies(pet_id, allergen, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Beef', 'practice', 'guardian_entered', 'guardian_entered')$$,
  '23514', null, 'a Guardian entry is Guardian-authored');
select throws_ok($$insert into public.pet_allergies(pet_id, allergen, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Beef', 'import', 'import', 'external_import')$$,
  '23514', null, 'an import names its source system');
select throws_ok($$insert into public.pet_allergies(pet_id, allergen, author_kind, source_kind, provenance_code, verification_status)
  values ('3d000000-0000-4000-8000-000000000001', 'Beef', 'guardian', 'guardian_entered', 'guardian_entered', 'verified')$$,
  '23514', null, 'nothing is marked verified in the MVP (practice attestation comes later)');
select throws_ok($$insert into public.pet_vaccinations(pet_id, vaccine_name, administered_on, expires_on, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'DHPP', '2026-11-01', '2026-10-01', 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '23514', null, 'a vaccination does not expire before it is given');
select throws_ok($$insert into public.pet_clinical_encounters(pet_id, encounter_on, veterinary_organization_id, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', '2026-11-02', '20000000-0000-0000-0000-000000000001', 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '23514', 'A veterinary record names a veterinary practice', 'a visit names a veterinary practice, not a pet business');
select throws_ok($$insert into public.veterinary_practitioners(organization_id, display_name) values ('20000000-0000-0000-0000-000000000001', 'Not a vet')$$,
  '23514', 'A veterinary record names a veterinary practice', 'practitioners belong to a veterinary practice');
select throws_ok($$insert into public.pet_vaccinations(pet_id, encounter_id, vaccine_name, administered_on, author_kind, source_kind, provenance_code)
  values ('30000000-0000-0000-0000-000000000001', '3d000000-0000-4000-8000-000000000031', 'Rabies', '2026-11-01', 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '23503', null, 'a record links only to an encounter of the same pet');
select throws_ok($$insert into public.pet_conditions(pet_id, condition_name, clinical_status, resolved_on, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Ear infection', 'active', '2026-11-01', 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '23514', null, 'only a resolved condition has a resolution date');

-- Reads ----------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_vaccinations)
  + (select count(*)::integer from public.pet_medications) + (select count(*)::integer from public.pet_allergies)
  + (select count(*)::integer from public.pet_conditions) + (select count(*)::integer from public.pet_measurements)
  + (select count(*)::integer from public.pet_care_records) + (select count(*)::integer from public.pet_health_documents), 8,
  'the primary Guardian reads every record');
select throws_ok($$insert into public.pet_allergies(pet_id, allergen, author_kind, source_kind, provenance_code)
  values ('3d000000-0000-4000-8000-000000000001', 'Beef', 'guardian', 'guardian_entered', 'guardian_entered')$$,
  '42501', null, 'the primary Guardian cannot write directly');
select throws_ok($$update public.pet_allergies set severity = 'severe'$$, '42501', null, 'records cannot be edited directly');
select throws_ok($$delete from public.pet_vaccinations$$, '42501', null, 'records cannot be deleted directly');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.pet_vaccinations), 1, 'a co-Guardian reads the records');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select is((select count(*)::integer from public.pet_vaccinations) + (select count(*)::integer from public.pet_allergies), 0,
  'a former Guardian reads nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_medications), 2,
  'a platform administrator reads health records (owner answer on #355 CLAUDE-12)');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_medications), 0,
  'an unrelated signed-in person (a shelter administrator) reads nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::integer from public.health_import_batches), 0, 'the administrator can read staging (empty here)');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_vaccinations), 0,
  'the practice named on the visit reads nothing (no practice access in the MVP)');
select is((select count(*)::integer from public.veterinary_practitioners), 1, 'practice members see their practitioners');
select is((select count(*)::integer from public.health_source_connections), 0, 'staging is hidden from practices');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.veterinary_practitioners), 0, 'other businesses do not see practitioners');
select is((select count(*)::integer from public.pet_health_documents), 0, 'a partner business reads no clinical record');

set local role anon;
select throws_ok($$select count(*) from public.pet_vaccinations$$, '42501', null, 'anonymous callers cannot read clinical records');
select throws_ok($$select count(*) from public.veterinary_practitioners$$, '42501', null, 'anonymous callers cannot read practitioners');

-- Staging shapes --------------------------------------------------------------------------
set local role postgres;
insert into public.health_source_connections(id, source_system_id, display_name)
  values ('3d000000-0000-4000-8000-000000000041', (select id from public.source_systems where code = 'csv'), 'CSV upload');
select lives_ok($$insert into public.health_import_batches(connection_id, status) values ('3d000000-0000-4000-8000-000000000041', 'pending')$$,
  'an import batch belongs to a source connection');
select throws_ok($$insert into public.health_mapping_versions(source_system_id, version, mapping) values ((select id from public.source_systems where code = 'csv'), 1, '[]')$$,
  '23514', null, 'a mapping is a JSON object');

-- Erasure keeps records (D-042 (6)): the author becomes anonymous.
update public.pet_vaccinations set author_profile_id = null where author_profile_id = '10000000-0000-0000-0000-000000000001';
select is((select count(*)::integer from public.pet_vaccinations where author_kind = 'guardian' and author_profile_id is null), 1,
  'a record keeps its author kind without the person');

-- A removed pet takes its records with it (the demo rebaseline relies on this).
delete from public.pets where id = '3d000000-0000-4000-8000-000000000001';
select is((select count(*)::integer from public.pet_clinical_encounters) + (select count(*)::integer from public.pet_vaccinations), 0,
  'deleting a pet removes its health records in one statement');

select * from finish();
rollback;

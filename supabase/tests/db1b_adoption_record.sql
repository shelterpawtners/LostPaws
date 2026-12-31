-- DB-1 slice B (#253): the canonical adoption record, fed by shelter
-- confirmation and by administrator-reviewed evidence, with provenance.
-- Personas (seed): A 10..01 primary of Demo Pet A (30..01); B 10..02 primary of
-- Demo Pet B (30..02); C 10..03 primary of a fixture pet (6c..01); admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

set local role postgres;
create temporary table t_ids(name text primary key, id uuid, token text, note text) on commit drop;
grant select, insert, update on t_ids to authenticated, anon;
insert into public.pets(id, created_by, name, species) values
  ('6c000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'Clover', 'rabbit');
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('6c000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'primary', 'active');

-- Uploaded paperwork.
create function pg_temp.upload(p_name text) returns void language sql security definer as $$
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', p_name) $$;
select pg_temp.upload('10000000-0000-0000-0000-000000000001/letter.pdf'), pg_temp.upload('10000000-0000-0000-0000-000000000002/contract.pdf'),
       pg_temp.upload('10000000-0000-0000-0000-000000000003/receipt.pdf');

-- IF-05 E2: these fixtures' shelter contacts are approved, so no administrator reviews the reply.
insert into public.approved_shelter_contacts(match_kind, match_value, shelter_name)
values ('domain', 'example.invalid', 'Fixture shelters');

-- Shelter-confirmation path ------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids(name, id) values ('req_a', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000001', 'Huron Valley Humane', 'Sam', 'verify@example.invalid', null, null, 'Demo Pet A', '2023-03-01'));
set local role postgres;
update t_ids set token = (select responder_token from public.issue_adoption_verification_token((select id from t_ids where name = 'req_a')))
where name = 'req_a';
select public.record_adoption_verification_delivery((select id from t_ids where name = 'req_a'), true);
set local role anon;
select is(public.respond_to_adoption_verification((select token from t_ids where name = 'req_a'), true, '2023-03-01', 'Jordan Shelter', 'Adoption lead', null),
  'confirmed', 'the shelter confirms by token (unchanged path)');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.pet_adoption_records where pet_id = '30000000-0000-0000-0000-000000000001'), 0,
  '#607: the reply alone does not verify the adoption');
insert into t_ids(name, id) select 'ev_a', evidence_review_id
from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000001', 'Huron Valley Humane', 'adoption_contract',
  '2023-03-01', '10000000-0000-0000-0000-000000000001/letter.pdf');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select review_status from public.review_adoption_evidence((select id from t_ids where name = 'ev_a'), 'verify')), 'verified',
  'an administrator approves the paperwork the shelter confirmed');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select record_status || '/' || adoption_date::text || '/' || first_verification_path || '/' || date_provenance_code || '/' || date_conflict
           from public.pet_adoption_records where pet_id = '30000000-0000-0000-0000-000000000001'),
  'verified/2023-03-01/administrator_evidence_review/platform_admin/false', 'both together create the canonical record');
select is((select verification_path || '/' || provenance_code || '/' || (adoption_verification_request_id = (select id from t_ids where name = 'req_a'))::text
           || '/' || (verified_by is null)::text
           from public.pet_adoption_record_sources where pet_id = '30000000-0000-0000-0000-000000000001' and verification_path = 'shelter_confirmation'),
  'shelter_confirmation/shelter_verified/true/true', 'the shelter''s source row keeps the request and its provenance');
select ok((select shelter_confirmed_at is not null from public.pets where id = '30000000-0000-0000-0000-000000000001'),
  'the legacy shelter-confirmed flag is still set');
select is((select count(*)::integer from public.pet_guardian_events
           where pet_id = '30000000-0000-0000-0000-000000000001' and event_type = 'adoption_corroborated' and actor_role = 'shelter'), 1,
  'the history records the shelter verification');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000001', 'Huron Valley Humane', 'adoption_contract')$$,
  '23514', 'This adoption is already verified', 'evidence is not taken for an already verified adoption');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.pet_adoption_records where pet_id = '30000000-0000-0000-0000-000000000001')
        + (select count(*)::integer from public.pet_adoption_record_sources where pet_id = '30000000-0000-0000-0000-000000000001'), 0,
  'another Guardian cannot read the adoption record or its sources');

-- Evidence submission ------------------------------------------------------------------------------
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', '  ', 'adoption_contract')$$,
  '22023', 'Shelter or rescue name is required', 'the shelter name is required');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'selfie')$$,
  '22023', 'Unknown evidence kind', 'the evidence kind is checked');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'adoption_contract', current_date + 1)$$,
  '22023', 'The adoption date cannot be in the future', 'the adoption date cannot be in the future');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'adoption_contract',
    null, '10000000-0000-0000-0000-000000000001/contract.pdf')$$,
  '22023', 'The evidence file must be in your own adoption-evidence folder', 'the evidence file must be in the submitter''s folder');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'adoption_contract',
    null, '10000000-0000-0000-0000-000000000002/../x.pdf')$$,
  '22023', null, 'a path that climbs out of the folder is refused');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000001', 'Detroit Dog Rescue', 'adoption_contract')$$,
  '42501', 'Primary Guardian authority is required', 'only the pet''s primary submits evidence');
select lives_ok($$insert into t_ids(name, id, note) select 'ev_b', evidence_review_id, review_status || '/' || changed
  from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'adoption_contract',
    '2022-06-01', '10000000-0000-0000-0000-000000000002/contract.pdf', 'Signed contract')$$, 'the primary submits evidence');
select is((select note from t_ids where name = 'ev_b'), 'pending/true', 'the evidence awaits review');
select is((select changed from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', 'adoption_contract',
    '2022-06-01', '10000000-0000-0000-0000-000000000002/contract.pdf')), false, 'the same submission again changes nothing');
select throws_ok($$select * from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000002', 'Other Rescue', 'adoption_receipt')$$,
  '23505', 'Adoption evidence is already awaiting review', 'one pending review per pet');
select is((select count(*)::integer from public.adoption_evidence_reviews), 1, 'the submitter reads their evidence review');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.adoption_evidence_reviews where pet_id = '30000000-0000-0000-0000-000000000002'), 0,
  'another Guardian cannot read it');

-- Administrator review ---------------------------------------------------------------------------------
select throws_ok($$select * from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'verify')$$,
  '42501', 'Administrator authority is required', 'a Guardian cannot review evidence');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'reject')$$,
  '22023', 'A note is required to reject evidence', 'a rejection needs a note');
select throws_ok($$select * from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'verify', null, null, gen_random_uuid())$$,
  '23503', 'Shelter organization not found', 'an unknown shelter organization is refused');
select is((select count(*)::integer from public.adoption_evidence_reviews where review_status = 'pending'), 1,
  'the administrator sees the evidence queue');
select lives_ok($$select * from public.platform_record_shelter_confirmation((select id from t_ids where name = 'ev_b'),
  'phone', 'Riley Rescue', now(), 'Confirmed on the phone')$$, 'the administrator records the shelter''s confirmation');
select lives_ok($$insert into t_ids(name, id, note) select 'rec_b', adoption_record_id, review_status || '/' || changed
  from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'verify', null, 'Contract matches')$$,
  'the administrator verifies the evidence');
select is((select note from t_ids where name = 'rec_b'), 'verified/true', 'the review is verified');
select is((select first_verification_path || '/' || adoption_date::text || '/' || date_provenance_code
           from public.pet_adoption_records where id = (select id from t_ids where name = 'rec_b')),
  'administrator_evidence_review/2022-06-01/platform_admin', 'administrator review creates the canonical record');
select is((select (verified_by = '10000000-0000-0000-0000-000000000005')::text || '/' || provenance_code
           from public.pet_adoption_record_sources where adoption_evidence_review_id = (select id from t_ids where name = 'ev_b')),
  'true/platform_admin', 'the source row names the reviewing administrator');
select is((select changed from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'verify')), false,
  'verifying again changes nothing');
select throws_ok($$select * from public.review_adoption_evidence((select id from t_ids where name = 'ev_b'), 'reject', null, 'x')$$,
  '23514', 'This evidence has already been reviewed', 'a verified review cannot be rejected');

-- Both paths for one pet: higher trust sets the date, the disagreement is kept -------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids(name, id) values ('req_b', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000002', 'Detroit Dog Rescue', null, 'rescue@example.invalid', null, null, 'Demo Pet B', '2022-06-05'));
set local role postgres;
update t_ids set token = (select responder_token from public.issue_adoption_verification_token((select id from t_ids where name = 'req_b')))
where name = 'req_b';
select public.record_adoption_verification_delivery((select id from t_ids where name = 'req_b'), true);
set local role anon;
select is(public.respond_to_adoption_verification((select token from t_ids where name = 'req_b'), true, '2022-06-05', 'Riley Rescue', null, null),
  'confirmed', 'the shelter later confirms the same adoption');
set local role postgres;
select is((select count(*)::integer from public.pet_adoption_records where pet_id = '30000000-0000-0000-0000-000000000002'), 1,
  'still one canonical record');
select is((select count(*)::integer from public.pet_adoption_record_sources where adoption_record_id = (select id from t_ids where name = 'rec_b')), 3,
  'the reply is added to the paperwork and the recorded confirmation');
select is((select adoption_date::text || '/' || date_provenance_code || '/' || date_conflict from public.pet_adoption_records
           where id = (select id from t_ids where name = 'rec_b')), '2022-06-01/platform_admin/true',
  'the administrator date (higher trust) stays; the shelter''s different date is flagged');

-- Pending evidence, then shelter, then administrator: the administrator date stays
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids(name, id) select 'ev_c', evidence_review_id
from public.submit_adoption_evidence('6c000000-0000-4000-8000-000000000001', 'Macomb Animal Control', 'adoption_receipt', '2021-01-02',
  '10000000-0000-0000-0000-000000000003/receipt.pdf');
insert into t_ids(name, id) values ('req_c', public.request_adoption_verification(
  '6c000000-0000-4000-8000-000000000001', 'Macomb Animal Control', null, null, '555-0101', null, 'Clover', '2021-01-01'));
set local role postgres;
update t_ids set token = (select responder_token from public.issue_adoption_verification_token((select id from t_ids where name = 'req_c')))
where name = 'req_c';
select public.record_adoption_verification_delivery((select id from t_ids where name = 'req_c'), true);
set local role anon;
select public.respond_to_adoption_verification((select token from t_ids where name = 'req_c'), true, '2021-01-01', 'Casey', null, null);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
-- IF-05 E2: a phone-only contact is not approved, so an administrator verifies the confirmation.
select is((select review_status from public.review_shelter_confirmation((select id from public.shelter_confirmation_reviews
           where adoption_verification_request_id = (select id from t_ids where name = 'req_c')), 'verify')), 'verified',
  'an administrator verifies a confirmation from an unapproved contact');
select is((select review_status from public.review_adoption_evidence((select id from t_ids where name = 'ev_c'), 'verify')), 'verified',
  'pending evidence is still verified after the shelter confirmed');
set local role postgres;
select is((select adoption_date::text || '/' || date_provenance_code || '/' || date_conflict || '/' || first_verification_path
           from public.pet_adoption_records where pet_id = '6c000000-0000-4000-8000-000000000001'),
  '2021-01-02/platform_admin/true/administrator_evidence_review', 'the higher-trust date is used and the conflict is kept');
select is((select from_value || '>' || to_value from public.pet_guardian_events
           where pet_id = '6c000000-0000-4000-8000-000000000001' and event_type = 'adoption_corroborated'), '2021-01-02>2021-01-02',
  'the confirmation is in the history and did not change the date');

-- Revocation -------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.revoke_pet_adoption_record((select id from public.pet_adoption_records limit 1), 'x')$$,
  '42501', 'Administrator authority is required', 'a Guardian cannot revoke an adoption record');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids(name, id) select 'rec_a', id from public.pet_adoption_records where pet_id = '30000000-0000-0000-0000-000000000001';
select throws_ok($$select * from public.revoke_pet_adoption_record((select id from t_ids where name = 'rec_a'), ' ')$$,
  '22023', 'A reason is required', 'a revocation needs a reason');
select is((select record_status || '/' || changed from public.revoke_pet_adoption_record((select id from t_ids where name = 'rec_a'), 'Shelter retracted')),
  'revoked/true', 'an administrator revokes the record');
select is((select changed from public.revoke_pet_adoption_record((select id from t_ids where name = 'rec_a'), 'again')), false,
  'revoking again changes nothing');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select review_status from public.submit_adoption_evidence('30000000-0000-0000-0000-000000000001', 'Huron Valley Humane', 'shelter_letter',
    null, '10000000-0000-0000-0000-000000000001/letter.pdf')),
  'pending', 'after a revocation the Guardian may submit evidence again');

-- Direct writes and history ------------------------------------------------------------------------------
select throws_ok($$insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at)
  values ('30000000-0000-0000-0000-000000000001', 'Self', 'shelter_confirmation', now())$$,
  '42501', null, 'a client cannot write the canonical record');
select throws_ok($$update public.adoption_evidence_reviews set review_status = 'verified'$$,
  '42501', null, 'a client cannot verify their own evidence');
set local role postgres;
select throws_ok($$update public.pet_adoption_record_sources set reported_adoption_date = '2000-01-01'$$,
  'P0001', 'Record is append-only', 'source rows are append-only');
select ok(exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'adoption_evidence_admin_read'),
  'administrators can read evidence files for review');

select * from finish();
rollback;

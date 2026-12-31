-- #607: a verified adoption needs its paperwork and the shelter's confirmation,
-- on every route and also for direct calls. Synthetic data; rolled back.
-- Personas (seed): Guardians A 10..01, B 10..02, C 10..03; shelter staff 10..04;
-- administrator 10..05; another shelter's staff 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5c700000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'Paper Humane Society', 'active', now(), false),
  ('5c700000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'shelter', 'shelter', 'Other Paper Rescue', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5c700000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5c700000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
-- One pet per case. pet 9 belongs to the administrator.
insert into public.pets(id, created_by, name, species)
select ('6d000000-0000-4000-8000-00000000000' || n)::uuid, g, 'Pet ' || n, 'dog'
from (select n, ('10000000-0000-0000-0000-00000000000' || case when n = 9 then 5 else 1 end)::uuid as g from generate_series(1, 9) n) x;
insert into public.guardianships(pet_id, guardian_id, relationship, status)
select p.id, p.created_by, 'primary', 'active' from public.pets p where p.id::text like '6d000000-%';
insert into public.approved_shelter_contacts(match_kind, match_value, shelter_name) values ('email', 'ok@paper.example', 'Paper Humane Society');
select set_config('storage.allow_delete_query', 'true', true);

create temp table t(k text primary key, id uuid, v text);
grant all on t to anon, authenticated;
create function pg_temp.i(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.v(p_k text) returns text language sql as $$ select v from t where k = p_k $$;
create function pg_temp.pet(p_n integer) returns uuid language sql as $$ select ('6d000000-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.upload(p_name text) returns void language sql as $$
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', p_name) $$;
create function pg_temp.remove(p_name text) returns integer language plpgsql as $$
declare n integer;
begin
  delete from storage.objects where bucket_id = 'adoption-evidence' and name = p_name;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.sees(p_name text) returns boolean language sql as $$
  select exists (select 1 from storage.objects where bucket_id = 'adoption-evidence' and name = p_name) $$;
-- Guardian A submits paperwork for a pet, as a direct call.
create function pg_temp.papers(p_n integer, p_shelter text default 'Paper Humane Society') returns uuid language sql as $$
  select evidence_review_id from public.submit_adoption_evidence(pg_temp.pet(p_n), p_shelter, 'adoption_contract',
    '2024-05-01', '10000000-0000-0000-0000-000000000001/contract.pdf') $$;
create function pg_temp.verify(p_id uuid, p_note text default null) returns text language sql as $$
  select review_status || '/' || changed from public.review_adoption_evidence(p_id, 'verify', null, p_note) $$;
create function pg_temp.confirm(p_id uuid) returns boolean language sql as $$
  select changed from public.platform_record_shelter_confirmation(p_id, 'phone', 'Sam at the desk', now(), 'Called the listed number') $$;
create function pg_temp.certified(p_pet uuid) returns boolean language sql security definer as $$
  select exists (select 1 from public.pet_adoption_records r where r.pet_id = p_pet and r.record_status = 'verified') $$;
create function pg_temp.verified(p_n integer) returns boolean language sql as $$ select pg_temp.certified(pg_temp.pet(p_n)) $$;
-- The Guardian asks, the shelter replies through its link.
create function pg_temp.reply(p_n integer, p_email text, p_yes boolean default true) returns uuid language plpgsql security definer as $$
declare v_req uuid; v_token text;
begin
  v_req := public.request_adoption_verification(pg_temp.pet(p_n), 'Paper Humane Society', null, p_email);
  select responder_token into v_token from public.issue_adoption_verification_token(v_req);
  perform public.record_adoption_verification_delivery(v_req, true);
  perform public.respond_to_adoption_verification(v_token, p_yes, '2024-05-02', 'Pat Paper', null, null);
  return v_req;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Who may call -----------------------------------------------------------------------------------------
select is((select count(*)::integer from unnest(array['public.set_adoption_paperwork(uuid,text)', 'public.adoption_paperwork(uuid)',
  'public.platform_record_shelter_confirmation(uuid,text,text,timestamp with time zone,text,date,uuid)', 'public.platform_adoption_proof(uuid[])']) f
  where has_function_privilege('anon', f, 'EXECUTE') or not has_function_privilege('authenticated', f, 'EXECUTE')), 0,
  'signed-in callers only');
select is((select count(*)::integer from unnest(array['private.adoption_confirmation_for(uuid)', 'private.adoption_proof_gap(uuid)',
  'private.adoption_keep_reply(uuid,date,uuid,uuid,text)', 'private.db1b_record_adoption(uuid,text,text,uuid,uuid,date,text,uuid,timestamp with time zone,uuid)']) f
  where has_function_privilege('authenticated', f, 'EXECUTE')), 0, 'the internal steps are not callable');
select ok(not (select b.public from storage.buckets b where b.id = 'adoption-evidence'), 'the files are private');

-- Guardian route: the file ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('01');
select throws_ok($$select * from public.submit_adoption_evidence(pg_temp.pet(1), 'Paper Humane Society', 'adoption_contract')$$,
  '22023', 'Upload the adoption paperwork first', 'paperwork cannot be submitted without a file');
select throws_ok($$select pg_temp.papers(1)$$, '22023', 'Upload the adoption paperwork first', 'nor with a file that was never uploaded');
select lives_ok($$select pg_temp.upload('10000000-0000-0000-0000-000000000001/contract.pdf')$$, 'the Guardian uploads the file');
select lives_ok($$insert into t select 'ev1', pg_temp.papers(1)$$, 'and submits it');

-- Guardian route: the confirmation -------------------------------------------------------------------
select throws_ok($$select pg_temp.confirm(pg_temp.i('ev1'))$$, '42501', null, 'a Guardian cannot record a confirmation');
select throws_ok($$select * from public.platform_adoption_proof(array[pg_temp.i('ev1')])$$, '42501', null, 'or read the proof list');
select throws_ok($$insert into public.adoption_shelter_confirmations(pet_id, confirmation_source, adoption_evidence_review_id, shelter_name, confirmed_by, method, confirmed_at, note)
  values (pg_temp.pet(1), 'recorded_by_admin', pg_temp.i('ev1'), 'x', 'x', 'phone', now(), 'x')$$, '42501', null, 'or write one directly');
select pg_temp.as_user('04');
select throws_ok($$select pg_temp.confirm(pg_temp.i('ev1'))$$, '42501', null, 'nor can shelter staff call the administrator command');
select pg_temp.as_user('05');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev1'))$$, '23514', 'The shelter''s confirmation is needed first',
  'a file alone cannot be approved');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev1'), 'Looks genuine')$$, '23514', 'The shelter''s confirmation is needed first', 'also not with a note');
select ok(not pg_temp.verified(1), 'and nothing was verified');
select is((select missing from public.platform_adoption_proof(array[pg_temp.i('ev1')])), 'shelter_confirmation_needed', 'the administrator sees what is missing');
select throws_ok($$select * from public.platform_record_shelter_confirmation(pg_temp.i('ev1'), 'guess', 'Sam', now(), 'x')$$, '22023', null, 'how is required');
select throws_ok($$select * from public.platform_record_shelter_confirmation(pg_temp.i('ev1'), 'phone', ' ', now(), 'x')$$, '22023', null, 'who is required');
select throws_ok($$select * from public.platform_record_shelter_confirmation(pg_temp.i('ev1'), 'phone', 'Sam', null, 'x')$$, '22023', null, 'when is required');
select throws_ok($$select * from public.platform_record_shelter_confirmation(pg_temp.i('ev1'), 'phone', 'Sam', now() + interval '1 day', 'x')$$, '22023', null, 'and not in the future');
select throws_ok($$select * from public.platform_record_shelter_confirmation(pg_temp.i('ev1'), 'phone', 'Sam', now(), '  ')$$, '22023', null, 'the note is required');
select throws_ok($$select pg_temp.confirm(gen_random_uuid())$$, 'P0002', null, 'an unknown review is refused');
select ok(pg_temp.confirm(pg_temp.i('ev1')), 'the administrator records the confirmation');
select ok(not pg_temp.confirm(pg_temp.i('ev1')), 'once');
select ok(not pg_temp.verified(1), 'a recorded confirmation alone does not verify');
select results_eq($$select missing, confirmation_source, confirmed_by, method, note, shelter_name_matches from public.platform_adoption_proof(array[pg_temp.i('ev1')])$$,
  $$values (null::text, 'recorded_by_admin', 'Sam at the desk', 'phone', 'Called the listed number', true)$$, 'the administrator sees the confirmation');
select is(pg_temp.verify(pg_temp.i('ev1')), 'verified/true', 'file and confirmation together are approved');
select is((select count(*)::integer from public.my_adoption_paper(pg_temp.pet(1))), 0, 'an administrator has no paper of their own there');
select pg_temp.as_user('01');
select is((select paper_path from public.my_adoption_paper(pg_temp.pet(1))), '10000000-0000-0000-0000-000000000001/contract.pdf', 'the Guardian finds their approved paper on the profile');
select is((select count(*)::integer from public.my_adoption_paper(pg_temp.pet(2))), 0, 'and none for a pet without an approved one');
select pg_temp.as_user('05');
select ok(pg_temp.verified(1), 'the adoption is verified');
select is((select string_agg(verification_path || ':' || provenance_code, ',' order by verification_path) from public.pet_adoption_record_sources where pet_id = pg_temp.pet(1)),
  'administrator_evidence_review:platform_admin,shelter_confirmation:platform_admin', 'both halves are kept as sources');
select is((select count(*)::integer from public.pawsport_certificates where pet_id = pg_temp.pet(1) and status = 'active'), 1, 'one card is issued');

-- The file is checked again at approval; older submissions may have none.
set local role postgres;
insert into public.adoption_evidence_reviews(id, pet_id, submitted_by, shelter_name, evidence_kind, evidence_path) values
  ('6e000000-0000-4000-8000-000000000002', pg_temp.pet(2), '10000000-0000-0000-0000-000000000001', 'Paper Humane Society', 'adoption_contract', null),
  ('6e000000-0000-4000-8000-000000000003', pg_temp.pet(3), '10000000-0000-0000-0000-000000000001', 'Paper Humane Society', 'adoption_contract', '10000000-0000-0000-0000-000000000001/gone.pdf');
set local role authenticated;
select pg_temp.as_user('05');
select ok(pg_temp.confirm('6e000000-0000-4000-8000-000000000002') and pg_temp.confirm('6e000000-0000-4000-8000-000000000003'), 'two older submissions are confirmed');
select throws_ok($$select pg_temp.verify('6e000000-0000-4000-8000-000000000002')$$, '23514', 'The adoption paperwork is needed first', 'a confirmation without a file cannot be approved');
select throws_ok($$select pg_temp.verify('6e000000-0000-4000-8000-000000000003')$$, '23514', 'The adoption paperwork is needed first', 'nor with a file that is missing');
select is((select review_status from public.review_adoption_evidence('6e000000-0000-4000-8000-000000000002', 'reject', null, 'Please upload the file')), 'rejected', 'it can be declined, so the Guardian can send a file');

-- The shelter's own reply --------------------------------------------------------------------------------
select pg_temp.as_user('01');
insert into t select 'req4', pg_temp.reply(4, 'ok@paper.example');
select ok(not pg_temp.verified(4), 'a reply from an approved contact alone does not verify');
insert into t select 'ev4', pg_temp.papers(4);
select ok(not pg_temp.verified(4), 'nor does submitting the paperwork after it');
select pg_temp.as_user('05');
select is((select confirmation_source || '/' || confirmed_by from public.platform_adoption_proof(array[pg_temp.i('ev4')])), 'shelter_reply/Pat Paper', 'the reply counts as the confirmation');
select is(pg_temp.verify(pg_temp.i('ev4')), 'verified/true', 'so the paperwork can be approved');
select is((select string_agg(provenance_code, ',' order by verification_path) from public.pet_adoption_record_sources where pet_id = pg_temp.pet(4)), 'platform_admin,shelter_verified', 'with the shelter as a source');

select pg_temp.as_user('01');
insert into t select 'req5', pg_temp.reply(5, 'someone@mail.example');
insert into t select 'ev5', pg_temp.papers(5);
select pg_temp.as_user('05');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev5'))$$, '23514', 'The shelter''s confirmation is needed first', 'a reply from an unknown contact does not count yet');
select is((select review_status || '/' || (adoption_record_id is null) from public.review_shelter_confirmation(
  (select id from public.shelter_confirmation_reviews where adoption_verification_request_id = pg_temp.i('req5')), 'verify')), 'verified/true', 'an administrator accepts it');
select ok(not pg_temp.verified(5), 'which alone does not verify');
select is(pg_temp.verify(pg_temp.i('ev5')), 'verified/true', 'then the paperwork can be approved');

select pg_temp.as_user('01');
insert into t select 'req6', pg_temp.reply(6, 'someone@mail.example');
insert into t select 'ev6', pg_temp.papers(6);
select pg_temp.as_user('05');
select is((select review_status from public.review_shelter_confirmation(
  (select id from public.shelter_confirmation_reviews where adoption_verification_request_id = pg_temp.i('req6')), 'reject', 'Not the shelter')), 'rejected', 'a declined reply');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev6'))$$, '23514', 'The shelter''s confirmation is needed first', 'never counts');

select pg_temp.as_user('01');
insert into t select 'req7', pg_temp.reply(7, 'ok@paper.example', false);
insert into t select 'ev7', pg_temp.papers(7);
select pg_temp.as_user('05');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev7'))$$, '23514', 'The shelter''s confirmation is needed first', 'nor does a shelter that said no');

-- A different shelter on the paperwork needs an explanation.
select pg_temp.as_user('01');
insert into t select 'req8', pg_temp.reply(8, 'ok@paper.example');
insert into t select 'ev8', pg_temp.papers(8, 'Some Other Rescue');
select pg_temp.as_user('05');
select is((select shelter_name_matches from public.platform_adoption_proof(array[pg_temp.i('ev8')])), false, 'the administrator sees that the names differ');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev8'))$$, '23514', 'The paperwork and the confirmation name different shelters. Add a note to approve', 'approving then needs a note');
select is(pg_temp.verify(pg_temp.i('ev8'), 'Same rescue, former name'), 'verified/true', 'with one it is approved');

-- A confirmation from before a revocation, or for another Guardian, does not count again.
select lives_ok($$select * from public.revoke_pet_adoption_record((select id from public.pet_adoption_records where pet_id = pg_temp.pet(4)), 'Shelter took it back')$$, 'a verified adoption is revoked');
select pg_temp.as_user('01');
insert into t select 'ev4b', pg_temp.papers(4);
select pg_temp.as_user('05');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev4b'))$$, '23514', 'The shelter''s confirmation is needed first', 'the old reply does not count for new paperwork');
set local role postgres;
insert into public.adoption_shelter_confirmations(pet_id, guardian_id, confirmation_source, adoption_verification_request_id, shelter_name, confirmed_at)
select pg_temp.pet(7), '10000000-0000-0000-0000-000000000002', 'shelter_reply', pg_temp.i('req7'), 'Paper Humane Society', now();
set local role authenticated;
select throws_ok($$select pg_temp.verify(pg_temp.i('ev7'))$$, '23514', 'The shelter''s confirmation is needed first', 'a confirmation of another Guardian''s adoption does not count');

-- An administrator does not decide their own adoption.
set local role postgres;
insert into storage.objects(bucket_id, name) values ('adoption-evidence', '10000000-0000-0000-0000-000000000005/own.pdf');
set local role authenticated;
insert into t select 'ev9', evidence_review_id from public.submit_adoption_evidence(pg_temp.pet(9), 'Paper Humane Society', 'adoption_contract', null, '10000000-0000-0000-0000-000000000005/own.pdf');
select throws_ok($$select pg_temp.confirm(pg_temp.i('ev9'))$$, '42501', 'Another administrator must decide your own adoption', 'an administrator cannot confirm their own adoption');
insert into t select 'req9', pg_temp.reply(9, 'mine@mail.example');
select throws_ok($$select * from public.review_shelter_confirmation((select id from public.shelter_confirmation_reviews
  where adoption_verification_request_id = pg_temp.i('req9')), 'verify')$$, '42501', 'Another administrator must decide your own adoption', 'or accept its reply');
select throws_ok($$select pg_temp.verify(pg_temp.i('ev9'))$$, '42501', 'Another administrator must decide your own adoption', 'or approve its paperwork');

-- Below the commands: no writer can start a verified adoption without both ---------------------------------
set local role postgres;
select throws_ok($$select private.db1b_record_adoption(pg_temp.pet(3), 'shelter_confirmation', 'shelter_verified', null, null, null, 'x', null, now())$$,
  '23514', 'The adoption paperwork is needed first', 'a confirmation cannot start one');
select throws_ok($$select private.db1b_record_adoption(pg_temp.pet(7), 'administrator_evidence_review', 'platform_admin', null, pg_temp.i('ev7'), null, 'x', null, now())$$,
  '23514', 'The shelter''s confirmation is needed first', 'nor can paperwork');
select throws_ok($$select private.db1b_record_adoption(pg_temp.pet(3), 'administrator_evidence_review', 'platform_admin', null, null, null, 'x', null, now())$$,
  '23514', 'The adoption paperwork is needed first', 'nor a review that names none');
select throws_ok($$select private.db1b_record_adoption(pg_temp.pet(3), 'shelter_record', 'shelter_verified', null, null, null, 'x', null, now())$$,
  '23514', 'The adoption paperwork is needed first', 'nor a shelter record that names none');
select ok(not pg_temp.verified(3) and not pg_temp.verified(7), 'and nothing stays behind');

-- A shelter records the adoption itself ----------------------------------------------------------------------
create function pg_temp.path(p_n text, p_org text default '1', p_act uuid default null) returns text language sql as $$
  select 'shelter/5c700000-0000-4000-8000-00000000000' || p_org || '/' || coalesce(p_act, pg_temp.i('act')) || '/00000000-0000-4000-8000-00000000000' || p_n || '.pdf' $$;
create function pg_temp.code() returns text language sql as $$ select signup_code from public.issue_adoption_signup_code(pg_temp.i('act')) $$;
create function pg_temp.token(p_code text) returns text language sql security definer as $$ select private.cl07b_token_for(p_code) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
set local role authenticated;
select pg_temp.as_user('04');
insert into t select 'sp', shelter_pet_id, pet_id::text from public.add_shelter_pet('5c700000-0000-4000-8000-000000000001', '{"pet_name":"Juniper","species":"dog"}');
insert into t select 'act', activation_id from public.name_shelter_pet_guardian(pg_temp.i('sp'), '{"adopter_name":"Casey",
  "adopter_email":"casey-paper@example.invalid","adoption_date":"2024-06-01","consent_basis":"adopter_requested"}');
select throws_ok($$select * from public.send_adoption_activation(pg_temp.i('act'))$$, '23514', 'Upload the adoption paperwork first', 'no invitation goes out without the paperwork');
select throws_ok($$select pg_temp.code()$$, '23514', 'Upload the adoption paperwork first', 'and no code');
select is((select paperwork_path is null and can_change from public.adoption_paperwork(pg_temp.i('act'))), true, 'the shelter sees that it is missing');

-- Who can add, open and remove the file.
select throws_ok($$select * from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('1'))$$, '22023', 'Upload the adoption paperwork first', 'a file that was never uploaded is refused');
select lives_ok($$select pg_temp.upload(pg_temp.path('1')), pg_temp.upload(pg_temp.path('2'))$$, 'staff upload files for their adoption');
select throws_ok($$select pg_temp.upload(pg_temp.path('1', '2'))$$, '42501', null, 'not under another shelter');
select throws_ok($$select pg_temp.upload(pg_temp.path('1', '1', gen_random_uuid()))$$, '42501', null, 'not for an adoption that does not exist');
select throws_ok($$select pg_temp.upload(replace(pg_temp.path('1'), '.pdf', '.html'))$$, '42501', null, 'not another kind of file');
select throws_ok($$select pg_temp.upload('shelter/loose.pdf')$$, '42501', null, 'not outside an adoption');
select ok(pg_temp.sees(pg_temp.path('1')), 'staff open the file');
select ok(not pg_temp.sees('10000000-0000-0000-0000-000000000001/contract.pdf'), 'but not what Guardians uploaded');
select pg_temp.as_user('06');
select ok(not pg_temp.sees(pg_temp.path('1')), 'another shelter cannot open it');
select is(pg_temp.remove(pg_temp.path('1')), 0, 'or remove it');
select throws_ok($$select pg_temp.upload(pg_temp.path('3'))$$, '42501', null, 'or add one');
select throws_ok($$select * from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('1'))$$, '42501', null, 'or put it in use');
select throws_ok($$select * from public.adoption_paperwork(pg_temp.i('act'))$$, '42501', null, 'or read where it is');
select pg_temp.as_user('03');
select ok(not pg_temp.sees(pg_temp.path('1')), 'a Guardian cannot open it');
select throws_ok($$select * from public.adoption_paperwork(pg_temp.i('act'))$$, '42501', null, 'or read where it is');
select pg_temp.as_user('05');
select ok(pg_temp.sees(pg_temp.path('1')), 'an administrator can open it');
select is((select can_change from public.adoption_paperwork(pg_temp.i('act'))), false, 'and read about it, not change it');
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select ok(not pg_temp.sees(pg_temp.path('1')), 'a visitor cannot open it');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$select * from public.set_adoption_paperwork(pg_temp.i('act'), '10000000-0000-0000-0000-000000000001/contract.pdf')$$, '22023', null, 'a Guardian''s file cannot be used for it');
select results_eq($$select paperwork_path, previous_path, changed from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('1'))$$, $$values (pg_temp.path('1'), null::text, true)$$, 'staff put the paperwork in use');
select is((select changed from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('1'))), false, 'again changes nothing');
select is((select previous_path from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('2'))), pg_temp.path('1'), 'it can be replaced');
select is(pg_temp.remove(pg_temp.path('2')), 0, 'the file in use cannot be removed');
select is(pg_temp.remove(pg_temp.path('1')), 1, 'the replaced one can');

-- With the paperwork the usual steps work.
select lives_ok($$insert into t select 'code', null, pg_temp.code()$$, 'now a code can be issued');
-- An invitation from before this rule: the paperwork is still missing.
set local role postgres;
create temp table kept as select id, paperwork_path, paperwork_uploaded_at from private.adoption_activations where id = pg_temp.i('act');
update private.adoption_activations set paperwork_path = null, paperwork_uploaded_at = null where id = pg_temp.i('act');
set local role authenticated;
select pg_temp.as_user('03');
select throws_ok($$select * from public.accept_adoption_signup_code(pg_temp.v('code'))$$, '23514', 'The adoption paperwork is needed first', 'an earlier invitation cannot be completed without it');
select ok(not pg_temp.certified(pg_temp.v('sp')::uuid), 'the pet does not count as adopted');
set local role postgres;
select is((select a.status || '/' || (select count(*) from public.guardianships g where g.pet_id = pg_temp.v('sp')::uuid) from private.adoption_activations a where a.id = pg_temp.i('act')), 'invited/0', 'nothing changed, and the code still works later');
update private.adoption_activations a set paperwork_path = k.paperwork_path, paperwork_uploaded_at = k.paperwork_uploaded_at from kept k where k.id = a.id;
set local role authenticated;
select is((select result from public.accept_adoption_signup_code(pg_temp.v('code'))), 'accepted', 'once it is there the Guardian completes the adoption');
select ok(pg_temp.certified(pg_temp.v('sp')::uuid), 'and it is verified');
-- The adopter keeps the paper on the pet's profile (20270101610000).
select ok(pg_temp.sees(pg_temp.path('2')), 'the adopter can open their own adoption paper');
select ok(not pg_temp.sees(pg_temp.path('1')), 'and no other file of the shelter');
select results_eq($$select paper_path, shelter_name from public.my_adoption_paper(pg_temp.v('sp')::uuid)$$,
  $$values (pg_temp.path('2'), 'Paper Humane Society')$$, 'and finds it on the profile');
select is(pg_temp.remove(pg_temp.path('2')), 0, 'but cannot remove it');
select throws_ok($$select * from private.own_adoption_papers('10000000-0000-0000-0000-000000000003')$$, '42501', null, 'nobody can ask for another person''s papers');
select pg_temp.as_user('02');
select ok(not pg_temp.sees(pg_temp.path('2')), 'someone else cannot open it');
select is((select count(*)::integer from public.my_adoption_paper(pg_temp.v('sp')::uuid)), 0, 'or find it');
select pg_temp.as_user('06');
select ok(not pg_temp.sees(pg_temp.path('2')), 'nor can another shelter');
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select ok(not pg_temp.sees(pg_temp.path('2')), 'nor can a visitor');
select throws_ok($$select * from public.my_adoption_paper(pg_temp.v('sp')::uuid)$$, '42501', null, 'who cannot ask either');
-- A change of Guardian: the new one never sees the earlier adopter's paper.
set local role postgres;
insert into public.guardianships(pet_id, guardian_id, relationship, status)
values (pg_temp.v('sp')::uuid, '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active');
set local role authenticated;
select pg_temp.as_user('02');
select ok(not pg_temp.sees(pg_temp.path('2')), 'a co-Guardian cannot open the adopter''s paper');
set local role postgres;
update public.guardianships set status = 'ended', ended_at = clock_timestamp(), end_reason = 'transferred'
where pet_id = pg_temp.v('sp')::uuid and guardian_id = '10000000-0000-0000-0000-000000000003';
update public.guardianships set relationship = 'primary'
where pet_id = pg_temp.v('sp')::uuid and guardian_id = '10000000-0000-0000-0000-000000000002' and status = 'active';
set local role authenticated;
select ok(not pg_temp.sees(pg_temp.path('2')), 'a later primary Guardian cannot open it');
select is((select count(*)::integer from public.my_adoption_paper(pg_temp.v('sp')::uuid)), 0, 'or find it on the profile');
select pg_temp.as_user('03');
select ok(not pg_temp.sees(pg_temp.path('2')), 'the adopter loses it when they stop being a Guardian');
select is((select count(*)::integer from public.my_adoption_paper(pg_temp.v('sp')::uuid)), 0, 'also on the profile');
select pg_temp.as_user('04');
select ok(pg_temp.sees(pg_temp.path('2')), 'the shelter keeps its file');
select pg_temp.as_user('04');
select throws_ok($$select * from public.set_adoption_paperwork(pg_temp.i('act'), pg_temp.path('2'))$$, '23514', null, 'the paperwork is fixed after adoption');
select throws_ok($$select pg_temp.upload(pg_temp.path('4'))$$, '42501', null, 'and no file can be added');
select is(pg_temp.remove(pg_temp.path('2')), 0, 'or removed');

-- Staff who leave lose access.
set local role postgres;
update public.organization_memberships set status = 'revoked' where organization_id = '5c700000-0000-4000-8000-000000000001';
set local role authenticated;
select ok(not pg_temp.sees(pg_temp.path('2')), 'former staff cannot open the file');

-- Adoptions verified before this rule keep their status -----------------------------------------------------------
set local role postgres;
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at, created_at)
values (pg_temp.pet(2), 'Paper Humane Society', 'shelter_confirmation', now() - interval '1 month', now() - interval '1 month');
set local role authenticated;
select pg_temp.as_user('01');
select lives_ok($$insert into t select 'req2', pg_temp.reply(2, 'ok@paper.example')$$, 'a reply about an adoption verified earlier is accepted');
select ok(pg_temp.verified(2), 'and that adoption stays verified');
select is((select count(*)::integer from public.pet_adoption_record_sources where pet_id = pg_temp.pet(2)), 1, 'with the reply added to it');

select * from finish();
rollback;

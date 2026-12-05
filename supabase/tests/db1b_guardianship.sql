-- DB-1 slice B (#253): guardianship foundation, policy switch, invitations,
-- ending a guardianship and the pet record status.
-- Personas (seed): A 10..01 primary of Demo Pet A (30..01); B 10..02 primary of
-- Demo Pet B (30..02); C 10..03 and D 10..04 have no pets; admin 10..05.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(81);

set local role postgres;
create temporary table t_ids(name text primary key, id uuid, token text, note text) on commit drop;
grant select, insert, update on t_ids to authenticated, anon;
-- Admin fixture pet (admin is its primary) to prove the status guard binds administrators too.
insert into public.pets(id, created_by, name, species) values
  ('6b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000005', 'Admin pet', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('6b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000005', 'primary', 'active');
-- A pending (not active) guardianship gives no access.
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003', 'co_guardian', 'pending');

-- Structure, RLS and grants ----------------------------------------------------------------
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relrowsecurity and c.relname in
           ('pet_guardian_events', 'guardianship_invitations', 'pet_death_records', 'pet_compassionate_transitions',
            'pet_adoption_records', 'pet_adoption_record_sources', 'adoption_evidence_reviews')), 7,
  'RLS is enabled on every new table');
select is((select count(*)::integer
           from unnest(array['pet_guardian_events', 'guardianship_invitations', 'pet_death_records', 'pet_compassionate_transitions',
                             'pet_adoption_records', 'pet_adoption_record_sources', 'adoption_evidence_reviews']) t(n)
           cross join unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p(priv)
           where has_table_privilege('authenticated', 'public.' || t.n, p.priv)
              or has_table_privilege('anon', 'public.' || t.n, p.priv)
              or has_table_privilege('anon', 'public.' || t.n, 'SELECT')), 0,
  'clients cannot write the new tables and anonymous callers cannot read them');
select is((select count(*)::integer
           from unnest(array['pet_guardian_events', 'guardianship_invitations', 'pet_death_records', 'pet_compassionate_transitions',
                             'pet_adoption_records', 'pet_adoption_record_sources', 'adoption_evidence_reviews']) t(n)
           where not has_table_privilege('service_role', 'public.' || t.n, 'SELECT')
              or has_table_privilege('service_role', 'public.' || t.n, 'INSERT')), 0,
  'server operations read the new tables and write them only through the RPCs');
select ok(not has_table_privilege('authenticated', 'public.guardianships', 'INSERT')
      and not has_table_privilege('authenticated', 'public.guardianships', 'UPDATE')
      and not has_table_privilege('authenticated', 'public.guardianships', 'DELETE')
      and not has_table_privilege('authenticated', 'public.pets', 'INSERT')
      and not has_table_privilege('authenticated', 'public.pets', 'DELETE')
      and has_table_privilege('authenticated', 'public.pets', 'UPDATE'),
  'clients cannot insert, change or delete guardianships, nor insert or delete pets; the Passport update stays');
select is((select count(*)::integer from pg_policies where schemaname = 'public'
           and policyname in ('guardian_add', 'pet_add')), 0, 'guardian_add and pet_add are removed');
select is((select count(*)::integer from unnest(array[
    'public.create_guardianship_invitation(uuid,text)', 'public.guardianship_invitation_by_token(text)',
    'public.accept_guardianship_invitation(text)', 'public.decline_guardianship_invitation(text)',
    'public.revoke_guardianship_invitation(uuid,text)', 'public.end_guardianship(uuid,text)',
    'public.set_pet_record_status(uuid,text,integer,text)', 'public.report_pet_death(uuid,date,text)',
    'public.withdraw_pet_death_report(uuid,text)', 'public.review_pet_death_report(uuid,text,date,text)',
    'public.submit_adoption_evidence(uuid,text,text,date,text,text)',
    'public.review_adoption_evidence(uuid,text,date,text,uuid)', 'public.revoke_pet_adoption_record(uuid,text)']) f(sig)
  where has_function_privilege('anon', f.sig, 'EXECUTE') or not has_function_privilege('authenticated', f.sig, 'EXECUTE')), 0,
  'every new RPC is executable by signed-in users only');
select is((select count(*)::integer from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname like 'db1b_%'
           and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'))), 0,
  'clients cannot execute any DB-1 B internal function');
select is((select count(*)::integer from pg_policies where (qual ilike '%from guardianships%' or with_check ilike '%from guardianships%')
           and schemaname in ('public', 'storage')), 0,
  'no pet or guardianship policy keeps its own guardianship predicate (all use is_active_guardian)');

-- Policy switch -----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000001'), 1, 'the active primary reads the pet');
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000002'), 0, 'another Guardian''s pet is not readable');
select throws_ok($$insert into public.guardianships(pet_id, guardian_id, relationship, status)
  values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'co_guardian', 'active')$$,
  '42501', null, 'a client cannot insert a guardianship directly');
select lives_ok($$update public.pets set breed = 'Mixed', weight_minor = 220, weight_unit = 'lb' where id = '30000000-0000-0000-0000-000000000001'$$,
  'the Passport edit still works for the primary');
select throws_ok($$update public.pets set life_status = 'deceased' where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Life and record status are set by the server', 'a Guardian cannot set life status directly');
select throws_ok($$update public.pets set record_status = 'archived' where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Life and record status are set by the server', 'a Guardian cannot set record status directly');
select throws_ok($$update public.pets set guardianship_revision = 9 where id = '30000000-0000-0000-0000-000000000001'$$,
  '42501', 'Life and record status are set by the server', 'a Guardian cannot change the guardianship revision');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$update public.pets set life_status = 'deceased' where id = '6b000000-0000-4000-8000-000000000001'$$,
  '42501', 'Life and record status are set by the server', 'a platform administrator cannot set life status directly either');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000002'), 0,
  'a pending guardianship gives no read access');

-- Onboarding ----------------------------------------------------------------------------------
select lives_ok($$insert into t_ids(name, id) values ('pip', public.save_guardian_onboarding_pet(
    '7b000000-0000-4000-8000-000000000001', 'Pip', 'cat'))$$, 'onboarding still creates a pet and its guardianship');
select is((select start_reason || '/' || relationship || '/' || (started_by = guardian_id)::text from public.guardianships
           where pet_id = (select id from t_ids where name = 'pip')), 'onboarding/primary/true',
  'onboarding records its start reason and actor');
select is(public.save_guardian_onboarding_pet('7b000000-0000-4000-8000-000000000001', 'Pip', 'cat'), (select id from t_ids where name = 'pip'),
  'an onboarding resubmission returns the same pet');
select is((select count(*)::integer from public.pet_guardian_events
           where pet_id = (select id from t_ids where name = 'pip') and event_type = 'guardianship_started'), 1,
  'onboarding writes one guardianship_started event');

-- Co-Guardian invitation ----------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'co_guardian')$$,
  '42501', 'Primary Guardian authority is required', 'only the pet''s primary can invite');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'owner')$$,
  '22023', null, 'an unknown invitation kind is refused');
select lives_ok($$insert into t_ids(name, id, token) select 'co', invitation_id, invitation_token
  from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'co_guardian')$$,
  'the primary creates a co-Guardian invitation');
select is((select status from public.guardianship_invitations where id = (select id from t_ids where name = 'co')), 'open',
  'the primary sees the open invitation');
select throws_ok($$select * from public.accept_guardianship_invitation((select token from t_ids where name = 'co'))$$,
  '23514', 'You cannot accept your own invitation', 'the inviter cannot accept their own invitation');
set local role postgres;
select is((select count(*)::integer from private.secure_tokens where purpose = 'guardianship_invitation'
           and token_digest = (select token from t_ids where name = 'co')), 0, 'the raw token is not stored');
set local role anon;
select throws_ok($$select * from public.accept_guardianship_invitation('x')$$, '42501', null,
  'an anonymous caller cannot accept an invitation');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select pet_name from public.guardianship_invitation_by_token((select token from t_ids where name = 'co'))), 'Demo Pet A',
  'the invitee previews the invitation');
select is((select count(*)::integer from public.guardianship_invitations), 0, 'the invitee cannot list invitations before responding');
select lives_ok($$insert into t_ids(name, id, note) select 'acc_co', guardianship_id, result || '/' || relationship
  from public.accept_guardianship_invitation((select token from t_ids where name = 'co'))$$, 'the invitee accepts');
select is((select note from t_ids where name = 'acc_co'), 'accepted/co_guardian', 'the invitee becomes a co-Guardian');
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000001'), 1, 'the co-Guardian reads the pet');
update public.pets set name = 'Renamed by co-Guardian' where id = '30000000-0000-0000-0000-000000000001';
select is((select name from public.pets where id = '30000000-0000-0000-0000-000000000001'), 'Demo Pet A',
  'a co-Guardian cannot edit the Passport (primary only, unchanged rule)');
select is((select result from public.accept_guardianship_invitation((select token from t_ids where name = 'co'))), 'unavailable',
  'a used invitation cannot be accepted again');
select is((select count(*)::integer from public.guardianships where pet_id = '30000000-0000-0000-0000-000000000001'), 1,
  'a co-Guardian sees only their own guardianship');
select is((select count(*)::integer from public.pet_guardian_events
           where pet_id = '30000000-0000-0000-0000-000000000001' and event_type = 'invitation_accepted'), 1,
  'the co-Guardian sees the pet''s history');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.guardianships where pet_id = '30000000-0000-0000-0000-000000000001' and ended_at is null), 2,
  'the primary sees every open guardianship of the pet');

-- Transfer --------------------------------------------------------------------------------------
select lives_ok($$insert into t_ids(name, id, token) select 'tr1', invitation_id, invitation_token
  from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'primary_transfer')$$, 'the primary creates a transfer invitation');
insert into t_ids(name, id, token) select 'tr2', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'primary_transfer');
select is((select status || '/' || status_reason from public.guardianship_invitations where id = (select id from t_ids where name = 'tr1')),
  'superseded/replaced_by_new_transfer_invitation', 'a new transfer invitation replaces the open one');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select result from public.accept_guardianship_invitation((select token from t_ids where name = 'tr1'))), 'unavailable',
  'a replaced transfer invitation cannot be accepted');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select result || '/' || relationship from public.accept_guardianship_invitation((select token from t_ids where name = 'tr2'))),
  'accepted/primary', 'the co-Guardian accepts the transfer and becomes primary');
set local role postgres;
select is((select guardian_id from public.guardianships where pet_id = '30000000-0000-0000-0000-000000000001'
           and relationship = 'primary' and ended_at is null), '10000000-0000-0000-0000-000000000004'::uuid,
  'exactly one open primary: the new one');
select is((select end_reason || '/' || status || '/' || ended_by::text from public.guardianships
           where pet_id = '30000000-0000-0000-0000-000000000001' and guardian_id = '10000000-0000-0000-0000-000000000001'),
  'transferred/ended/10000000-0000-0000-0000-000000000004', 'the former primary''s guardianship ends as transferred, with its actor');
select is((select end_reason from public.guardianships where pet_id = '30000000-0000-0000-0000-000000000001'
           and guardian_id = '10000000-0000-0000-0000-000000000004' and relationship = 'co_guardian'), 'promoted',
  'the promoted co-Guardian row ends as promoted');
select is((select start_reason from public.guardianships where pet_id = '30000000-0000-0000-0000-000000000001'
           and guardian_id = '10000000-0000-0000-0000-000000000004' and relationship = 'primary'), 'transfer',
  'the new primary row starts as transfer');
select is((select guardianship_revision from public.pets where id = '30000000-0000-0000-0000-000000000001'), 2,
  'each accepted invitation moved the pet''s guardianship revision once');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.pets where id = '30000000-0000-0000-0000-000000000001'), 0,
  'the former primary (and creator) no longer reads the pet');
select throws_ok($$select * from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'co_guardian')$$,
  '42501', 'Primary Guardian authority is required', 'the former primary cannot invite');
-- A former primary cannot use an old onboarding submission to edit or retake a transferred pet.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids(name, id, token) select 'tr_pip', invitation_id, invitation_token
from public.create_guardianship_invitation((select id from t_ids where name = 'pip'), 'primary_transfer');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select result from public.accept_guardianship_invitation((select token from t_ids where name = 'tr_pip'))), 'accepted',
  'Pip is transferred to Guardian B');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.save_guardian_onboarding_pet('7b000000-0000-4000-8000-000000000001', 'Taken back', 'cat')$$,
  '42501', 'Primary Guardian authority is required', 'an onboarding resubmission by the former primary is refused');

-- Ending a guardianship -----------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
insert into t_ids(name, id, token) select 'co3', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'co_guardian');
insert into t_ids(name, id, token) select 'co_open', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'co_guardian');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids(name, id) select 'b_co', guardianship_id from public.accept_guardianship_invitation((select token from t_ids where name = 'co3'));
set local role postgres;
insert into t_ids(name, id) select 'd_primary', id from public.guardianships
where pet_id = '30000000-0000-0000-0000-000000000001' and relationship = 'primary' and ended_at is null;
set local role authenticated;
select throws_ok($$select * from public.end_guardianship((select id from t_ids where name = 'd_primary'))$$,
  '42501', 'Not authorized for this guardianship', 'a co-Guardian cannot end the primary''s guardianship');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok($$select * from public.end_guardianship((select id from t_ids where name = 'd_primary'))$$,
  '23514', 'A primary Guardian hands the pet over with a transfer invitation', 'a primary cannot simply leave');
select is((select guardianship_status || '/' || changed from public.end_guardianship((select id from t_ids where name = 'b_co'))),
  'ended/true', 'the primary removes a co-Guardian');
select is((select guardianship_status || '/' || changed from public.end_guardianship((select id from t_ids where name = 'b_co'))),
  'ended/false', 'removing again changes nothing');
select is((select end_reason from public.guardianships where id = (select id from t_ids where name = 'b_co')), 'removed_by_primary',
  'the removal is recorded with its reason');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.end_guardianship((select id from t_ids where name = 'd_primary'))$$,
  '42501', 'Not authorized for this guardianship', 'an unrelated person cannot end a guardianship');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.end_guardianship((select id from t_ids where name = 'd_primary'))$$,
  '22023', 'A reason is required', 'an administrator must give a reason');
select is((select guardianship_status from public.end_guardianship((select id from t_ids where name = 'd_primary'), 'Synthetic review')),
  'ended', 'an administrator ends a guardianship with a reason');
set local role postgres;
select is((select status || '/' || status_reason from public.guardianship_invitations where id = (select id from t_ids where name = 'co_open')),
  'superseded/inviter_guardianship_ended', 'open invitations close when their inviter''s guardianship ends');
select is((select end_reason from public.guardianships where id = (select id from t_ids where name = 'd_primary')), 'administrator',
  'the administrator end reason is recorded');

-- Decline, revoke and expiry --------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids(name, id, token) select 'cob', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000002', 'co_guardian');
insert into t_ids(name, id, token) select 'cob2', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000002', 'co_guardian');
insert into t_ids(name, id, token) select 'cob3', invitation_id, invitation_token
from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000002', 'co_guardian');
select throws_ok($$select public.decline_guardianship_invitation((select token from t_ids where name = 'cob'))$$,
  '23514', null, 'the inviter revokes rather than declines');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is(public.decline_guardianship_invitation((select token from t_ids where name = 'cob')), 'declined', 'the invitee declines');
select is((select count(*)::integer from public.guardianship_invitations where id = (select id from t_ids where name = 'cob')), 1,
  'the person who declined sees that invitation');
select throws_ok($$select * from public.revoke_guardianship_invitation((select id from t_ids where name = 'cob2'))$$,
  '42501', 'Not authorized for this invitation', 'only the primary or an administrator revokes');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select invitation_status || '/' || changed from public.revoke_guardianship_invitation((select id from t_ids where name = 'cob2'))),
  'revoked/true', 'the primary revokes an invitation');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select result from public.accept_guardianship_invitation((select token from t_ids where name = 'cob2'))), 'unavailable',
  'a revoked invitation cannot be accepted');
set local role postgres;
update public.guardianship_invitations set expires_at = now() - interval '1 minute' where id = (select id from t_ids where name = 'cob3');
set local role authenticated;
select is((select result from public.accept_guardianship_invitation((select token from t_ids where name = 'cob3'))), 'unavailable',
  'an expired invitation cannot be accepted');
set local role postgres;
select is((select status from public.guardianship_invitations where id = (select id from t_ids where name = 'cob3')), 'expired',
  'an expired invitation is marked expired');

-- Record status --------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select record_status || '/' || status_revision || '/' || changed
           from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'archive')), 'archived/1/true',
  'the primary archives the pet record');
select is((select changed from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'archive')), false,
  'archiving again changes nothing');
select throws_ok($$select * from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000002', 'co_guardian')$$,
  '23514', 'This pet record is not active', 'an archived record takes no invitations');
select throws_ok($$select * from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'restore', 0)$$,
  '40001', 'The pet changed since it was read', 'a stale revision is refused');
select throws_ok($$select * from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'withdraw', null, 'x')$$,
  '42501', null, 'a Guardian cannot withdraw a record');
select is((select record_status from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'restore', 1)), 'active',
  'the primary restores the record');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'withdraw')$$,
  '22023', 'A reason is required', 'withdrawal needs a reason');
select is((select record_status from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'withdraw', null, 'Duplicate record')),
  'withdrawn', 'an administrator withdraws a record');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.set_pet_record_status('30000000-0000-0000-0000-000000000002', 'restore')$$,
  '42501', null, 'only an administrator restores a withdrawn record');
select is((select count(*)::integer from public.pet_guardian_events
           where pet_id = '30000000-0000-0000-0000-000000000002' and event_type = 'record_status_changed'), 3,
  'every record status change is in the pet history');
set local role postgres;
select ok(exists (select 1 from private.audit_events where action = 'pet_record_status_changed'
                  and target_id = '30000000-0000-0000-0000-000000000002'),
  'record status changes are also in the platform audit log');
select throws_ok($$update public.pet_guardian_events set reason = 'edited' where pet_id = '30000000-0000-0000-0000-000000000002'$$,
  'P0001', 'Record is append-only', 'history rows cannot be edited');

select * from finish();
rollback;

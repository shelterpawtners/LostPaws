-- DB-1 slice B (#253): Guardian-reported death, administrator review and the
-- one-year compassionate transition stored as data only.
-- Personas (seed): A 10..01 primary of Demo Pet A (30..01); B 10..02 primary of
-- Demo Pet B (30..02); D 10..04 is made a co-Guardian of Pet A; admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

set local role postgres;
create temporary table t_ids(name text primary key, id uuid, note text) on commit drop;
grant select, insert, update on t_ids to authenticated, anon;
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'co_guardian', 'active');

-- Report ---------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-20')$$,
  '42501', 'Primary Guardian authority is required', 'a co-Guardian cannot report a death');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-20')$$,
  '42501', 'Primary Guardian authority is required', 'another Guardian cannot report a death');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
update public.pets set birth_date = '2020-01-01' where id = '30000000-0000-0000-0000-000000000001';
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', null)$$,
  '22023', 'The date of death is required', 'the date of death is required');
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', current_date + 1)$$,
  '22023', 'The date of death cannot be in the future', 'the date of death cannot be in the future');
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2019-12-31')$$,
  '22023', 'The date of death is before the pet''s birth date', 'the date of death cannot precede the birth date');
select lives_ok($$insert into t_ids(name, id, note) select 'death_a', death_record_id,
    review_status || '/' || life_status || '/' || status_revision || '/' || changed
  from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-20', 'Peacefully at home')$$,
  'the primary reports a death');
select is((select note from t_ids where name = 'death_a'), 'pending/deceased/1/true', 'the report is pending and the pet is deceased at once');
select is((select life_status || '/' || (life_status_changed_at is not null)::text from public.pets
           where id = '30000000-0000-0000-0000-000000000001'), 'deceased/true', 'life status is stored on the pet');
select is((select death_date::text || '/' || (reported_at is not null)::text || '/' || (verified_at is null)::text
           from public.pet_death_records where id = (select id from t_ids where name = 'death_a')),
  '2026-11-20/true/true', 'death date, reported time and verification time are stored separately');
select is((select count(*)::integer from public.pet_compassionate_transitions), 1, 'the primary sees only their own transition row');
select is((select starts_on::text || '/' || ends_on::text || '/' || status || '/' || start_basis
           from public.pet_compassionate_transitions), '2026-11-20/2027-11-20/recorded/death_date',
  'the transition runs one year from the actual date of death');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.pet_compassionate_transitions where pet_id = '30000000-0000-0000-0000-000000000001'), 1,
  'the co-Guardian has their own transition row (keyed to their guardianship)');
select is((select count(*)::integer from public.pet_death_records where pet_id = '30000000-0000-0000-0000-000000000001'), 1,
  'the co-Guardian reads the death record');
select throws_ok($$select * from public.withdraw_pet_death_report((select id from t_ids where name = 'death_a'))$$,
  '42501', 'Primary Guardian authority is required', 'a co-Guardian cannot withdraw the report');
set local role postgres;
select is((select count(*)::integer from public.pet_compassionate_transitions
           where death_record_id = (select id from t_ids where name = 'death_a')), 2,
  'one transition per guardianship active at the time of the report');

-- Repeat and correction while pending ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select changed from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-20')), false,
  'repeating the same report changes nothing');
select is((select changed from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-19')), true,
  'a pending report can be corrected');
select is((select starts_on::text || '/' || ends_on::text from public.pet_compassionate_transitions), '2026-11-19/2027-11-19',
  'the correction moves the transition');
select is((select count(*)::integer from public.pet_death_records where pet_id = '30000000-0000-0000-0000-000000000001'), 1,
  'a correction does not create a second record');
select throws_ok($$select * from public.create_guardianship_invitation('30000000-0000-0000-0000-000000000001', 'primary_transfer')$$,
  '23514', 'A transfer is not available for a pet reported as deceased', 'no transfer of a pet reported as deceased');

-- Administrator review ------------------------------------------------------------------------------
select throws_ok($$select * from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'verify')$$,
  '42501', 'Administrator authority is required', 'a Guardian cannot review');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'approve')$$,
  '22023', null, 'an unknown decision is refused');
select throws_ok($$select * from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'reject')$$,
  '22023', 'A note is required to reject a report', 'a rejection needs a note');
select is((select count(*)::integer from public.pet_death_records where review_status = 'pending'), 1,
  'the administrator sees the review queue');
select is((select review_status || '/' || life_status || '/' || changed
           from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'verify', '2026-11-18', 'Vet letter seen')),
  'verified/deceased/true', 'the administrator verifies, correcting the date');
select is((select death_date::text || '/' || (verified_at is not null)::text || '/' || (reviewed_by = '10000000-0000-0000-0000-000000000005')::text
           from public.pet_death_records where id = (select id from t_ids where name = 'death_a')),
  '2026-11-18/true/true', 'the verification time and reviewer are recorded');
select is((select count(*)::integer from public.pet_compassionate_transitions
           where death_record_id = (select id from t_ids where name = 'death_a') and starts_on = '2026-11-18' and ends_on = '2027-11-18'), 2,
  'the corrected date moves every transition row');
select is((select changed from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'verify')), false,
  'verifying again changes nothing');
select throws_ok($$select * from public.review_pet_death_report((select id from t_ids where name = 'death_a'), 'reject', null, 'x')$$,
  '23514', 'Only a pending report can be rejected', 'a verified report cannot be rejected');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.report_pet_death('30000000-0000-0000-0000-000000000001', '2026-11-17')$$,
  '23514', null, 'after verification only an administrator corrects the date');
select throws_ok($$select * from public.withdraw_pet_death_report((select id from t_ids where name = 'death_a'))$$,
  '23514', null, 'a verified report cannot be withdrawn by the Guardian');
select is((select string_agg(event_type, ',' order by occurred_at) from public.pet_guardian_events
           where related_id = (select id from t_ids where name = 'death_a')),
  'death_reported,life_status_changed,death_report_corrected,death_report_corrected,death_verified',
  'the history records report, life status, corrections and verification');

-- Withdrawal and rejection --------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids(name, id) select 'death_b1', death_record_id
from public.report_pet_death('30000000-0000-0000-0000-000000000002', current_date - 3);
select is((select review_status || '/' || life_status || '/' || changed
           from public.withdraw_pet_death_report((select id from t_ids where name = 'death_b1'), 'Reported by mistake')),
  'withdrawn/living/true', 'the primary withdraws a mistaken report and the pet is living again');
select is((select changed from public.withdraw_pet_death_report((select id from t_ids where name = 'death_b1'))), false,
  'withdrawing again changes nothing');
select is((select status || '/' || cancel_reason || '/' || (cancelled_at is not null)::text from public.pet_compassionate_transitions
           where death_record_id = (select id from t_ids where name = 'death_b1')), 'cancelled/death_report_withdrawn/true',
  'the transition row is kept and marked cancelled');
select is((select (withdrawn_at is not null)::text || '/' || (withdrawn_by = '10000000-0000-0000-0000-000000000002')::text
           from public.pet_death_records where id = (select id from t_ids where name = 'death_b1')), 'true/true',
  'the withdrawal time and actor are recorded');
insert into t_ids(name, id) select 'death_b2', death_record_id
from public.report_pet_death('30000000-0000-0000-0000-000000000002', current_date - 2);
select is((select life_status from public.pets where id = '30000000-0000-0000-0000-000000000002'), 'deceased',
  'a new report after a withdrawal is allowed');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select review_status || '/' || life_status || '/' || changed
           from public.review_pet_death_report((select id from t_ids where name = 'death_b2'), 'reject', null, 'Pet seen alive at a partner')),
  'rejected/living/true', 'an administrator rejects a report; the pet is living again');
select is((select changed from public.review_pet_death_report((select id from t_ids where name = 'death_b2'), 'reject', null, 'again')), false,
  'rejecting again changes nothing');
select is((select status || '/' || cancel_reason from public.pet_compassionate_transitions
           where death_record_id = (select id from t_ids where name = 'death_b2')), 'cancelled/death_report_rejected',
  'a rejection cancels the transition row');
set local role postgres;
select is((select status_revision from public.pets where id = '30000000-0000-0000-0000-000000000002'), 4,
  'each life status change moved the status revision');

-- Direct writes are refused ------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$insert into public.pet_death_records(pet_id, death_date) values ('30000000-0000-0000-0000-000000000001', '2026-01-01')$$,
  '42501', null, 'a client cannot write a death record directly');
select throws_ok($$update public.pet_compassionate_transitions set ends_on = '2030-01-01'$$,
  '42501', null, 'a client cannot change a transition');
select throws_ok($$update public.pet_death_records set review_status = 'verified'$$,
  '42501', null, 'a client cannot verify a death record');
set local role anon;
select throws_ok($$select count(*) from public.pet_death_records$$, '42501', null, 'anonymous callers cannot read death records');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.pet_death_records) + (select count(*)::integer from public.pet_compassionate_transitions), 0,
  'an unrelated person reads no death records or transitions');

-- A guardian whose guardianship ends keeps their own transition row, not the pet's records --------------
set local role postgres;
update public.guardianships set status = 'ended', ended_at = now()
where pet_id = '30000000-0000-0000-0000-000000000001' and guardian_id = '10000000-0000-0000-0000-000000000004';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.pet_death_records), 0, 'a former co-Guardian no longer reads the pet''s death record');
select is((select count(*)::integer from public.pet_compassionate_transitions), 1, 'a former co-Guardian still reads their own transition row');

-- Only the slice B writers and the IF-05 certification check read the transition table ------------------
set local role postgres;
select is((select count(*)::integer from pg_proc p
           where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
             and p.prosrc ilike '%pet_compassionate_transitions%'
             and p.proname not in ('report_pet_death', 'db1b_cancel_transitions', 'db1b_move_transitions',
                                   'if05_certification', 'if05_guard_claim_evidence_basis')), 0,
  'no other function reads the transition (its only effect is IF-05 certified claims)');
select is((select count(*)::integer from pg_policies
           where tablename <> 'pet_compassionate_transitions' and (qual ilike '%compassionate%' or with_check ilike '%compassionate%')), 0,
  'no access policy depends on the transition');
select is((select count(*)::integer from pg_views where definition ilike '%pet_compassionate_transitions%'), 0,
  'no view exposes the transition');

select * from finish();
rollback;

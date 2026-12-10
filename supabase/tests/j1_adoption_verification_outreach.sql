-- J1 (#442): adoption verification outreach sender contract.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

-------------------------------------------------------------------------------
-- Privileges: service role only
-------------------------------------------------------------------------------
select ok(has_function_privilege('service_role', 'public.claim_adoption_verification_outreach(integer,integer)', 'execute'), 'service role can claim outreach');
select ok(has_function_privilege('service_role', 'public.complete_adoption_verification_outreach(uuid,uuid,boolean,text)', 'execute'), 'service role can complete outreach');
select ok(has_function_privilege('service_role', 'public.expire_adoption_verification_requests(integer)', 'execute'), 'service role can expire requests');
select ok(has_function_privilege('service_role', 'public.record_adoption_verification_expiry_notice(uuid,boolean,text)', 'execute'), 'service role can record expiry notices');
select ok(not has_function_privilege('authenticated', 'public.claim_adoption_verification_outreach(integer,integer)', 'execute')
          and not has_function_privilege('anon', 'public.claim_adoption_verification_outreach(integer,integer)', 'execute'), 'clients cannot claim outreach or see raw tokens');
select ok(not has_function_privilege('authenticated', 'public.complete_adoption_verification_outreach(uuid,uuid,boolean,text)', 'execute')
          and not has_function_privilege('anon', 'public.complete_adoption_verification_outreach(uuid,uuid,boolean,text)', 'execute'), 'clients cannot record delivery');
select ok(not has_function_privilege('authenticated', 'public.expire_adoption_verification_requests(integer)', 'execute')
          and not has_function_privilege('anon', 'public.expire_adoption_verification_requests(integer)', 'execute'), 'clients cannot expire requests');
select ok(not has_function_privilege('authenticated', 'public.record_adoption_verification_expiry_notice(uuid,boolean,text)', 'execute')
          and not has_function_privilege('anon', 'public.record_adoption_verification_expiry_notice(uuid,boolean,text)', 'execute'), 'clients cannot record expiry notices');
select ok(not has_table_privilege('authenticated', 'private.adoption_verification_outreach', 'select'), 'the outreach ledger is not readable by clients');

create temp table j1(k text primary key, request_id uuid, lease uuid, token text, expires_at timestamptz);
grant select, insert, update, delete on j1 to authenticated, anon, service_role;

-------------------------------------------------------------------------------
-- Guardian A submits a request for a demo pet: never claimed
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into j1(k, request_id) values ('r1', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000001', 'Royal Oak Test Shelter', 'Pat Responder',
  ' Adoptions@Example.invalid ', null, null, 'Biscuit', '2026-11-01'));
set constraints all immediate;
select throws_ok($$select * from public.claim_adoption_verification_outreach(25, 300)$$, '42501', null,
                 'a signed-in Guardian cannot run the sender');

reset role;
set local role service_role;
select is((select count(*)::int from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1')),
          0, 'requests for demo pets are never emailed');

-------------------------------------------------------------------------------
-- Initial send
-------------------------------------------------------------------------------
reset role;
update public.pets set is_demo = false where id in ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002');

set local role service_role;
create temp table j1_claim as
  select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1');
select is((select count(*)::int from j1_claim), 1, 'a submitted request with a shelter email is claimed');
select is((select outreach_kind from j1_claim), 'initial', 'first claim is the initial send');
select is((select reminder_number from j1_claim), 0::smallint, 'initial send has no reminder number');
select is((select length(responder_token) from j1_claim), 64, 'service receives a 64-character responder token');
select is((select shelter_email from j1_claim), 'adoptions@example.invalid', 'shelter email is trimmed and lower-cased');
select is((select pet_name from j1_claim), 'Biscuit', 'the pet name at adoption is used');
select ok((select token_expires_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 minute' from j1_claim), 'link expires 30 days after the send');
update j1 set lease = c.lease_token, token = c.responder_token, expires_at = c.token_expires_at from j1_claim c where j1.k = 'r1';

reset role;
select is((select status::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')), 'delivery_pending', 'claimed request is delivery_pending');
select is((select token_digest from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          encode(extensions.digest((select token from j1 where k = 'r1'), 'sha256'), 'hex'), 'only the digest of the raw token is stored');

set local role service_role;
select is((select count(*)::int from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1')),
          0, 'a leased request is not claimed twice');
select is(public.complete_adoption_verification_outreach((select request_id from j1 where k = 'r1'), gen_random_uuid(), true),
          'stale_lease', 'a lease that is not current changes nothing');
select is(public.complete_adoption_verification_outreach((select request_id from j1 where k = 'r1'), (select lease from j1 where k = 'r1'), true),
          'sent', 'the current lease records a delivered email');
select is(public.complete_adoption_verification_outreach((select request_id from j1 where k = 'r1'), (select lease from j1 where k = 'r1'), true),
          'stale_lease', 'a completed lease cannot be replayed');

reset role;
select is((select status::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')), 'sent', 'delivered request is sent');
select is((select extract(day from next_reminder_at - sent_at)::int from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          10, 'first reminder is due on day 10');

-------------------------------------------------------------------------------
-- Cross-tenant and Guardian boundaries
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::int from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          0, 'another Guardian cannot see the request');
update public.adoption_verification_requests set status = 'confirmed' where id = (select request_id from j1 where k = 'r1');
set constraints all immediate;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
update public.adoption_verification_requests set status = 'confirmed', next_reminder_at = null where id = (select request_id from j1 where k = 'r1');
set constraints all immediate;
reset role;
select is((select status::text || ':' || (next_reminder_at is not null)::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          'sent:true', 'neither Guardian can change delivery state directly');

set local role anon;
select is((select pet_name_at_adoption from public.adoption_verification_by_token((select token from j1 where k = 'r1'))), 'Biscuit', 'the emailed link opens the responder view');

-------------------------------------------------------------------------------
-- Reminders on days 10, 20 and 27
-------------------------------------------------------------------------------
reset role;
set local role service_role;
select is((select count(*)::int from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1')),
          0, 'no reminder before day 10');
reset role;
update public.adoption_verification_requests
set sent_at = now() - interval '10 days 1 minute', next_reminder_at = now() - interval '1 minute'
where id = (select request_id from j1 where k = 'r1');

set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1');
select is((select outreach_kind || ':' || reminder_number from j1_claim), 'reminder:1', 'day 10 claims reminder 1');
select is((select token_expires_at from j1_claim), (select expires_at from j1 where k = 'r1'), 'a reminder keeps the original expiry');
select isnt((select responder_token from j1_claim), (select token from j1 where k = 'r1'), 'a reminder carries a fresh link');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), true),
          'reminder_recorded', 'reminder 1 is recorded');
reset role;
select is((select reminder_count::int || ':' || extract(day from next_reminder_at - sent_at)::int from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          '1:20', 'reminder 2 is due on day 20');

set local role anon;
select is((select count(*)::int from public.adoption_verification_by_token((select token from j1 where k = 'r1'))), 1, 'the first link still works after a reminder');

-- Reminder failures: three in a row stop reminders.
reset role;
update public.adoption_verification_requests set next_reminder_at = now() - interval '1 minute' where id = (select request_id from j1 where k = 'r1');
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'resend_500'),
          'reminder_retry', 'a failed reminder is retried');
select is((select count(*)::int from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1')),
          0, 'a failed reminder waits before retrying');
reset role;
update private.adoption_verification_outreach set retry_after = null where request_id = (select request_id from j1 where k = 'r1');
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'Bad Code!'),
          'reminder_retry', 'a second failed reminder is retried');
reset role;
select is((select last_error_code from private.adoption_verification_outreach where request_id = (select request_id from j1 where k = 'r1')),
          'transport_failed', 'unsafe provider error codes are normalised');
update private.adoption_verification_outreach set retry_after = null where request_id = (select request_id from j1 where k = 'r1');
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r1');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'resend_500'),
          'reminders_stopped', 'three failed reminders in a row stop reminders');
reset role;
select is((select reminder_count::int || ':' || coalesce(next_reminder_at::text, 'none') || ':' || status::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')),
          '1:none:viewed', 'the viewed request stays open with no further reminders');

-------------------------------------------------------------------------------
-- Expiry on day 30 and one Guardian notice
-------------------------------------------------------------------------------
update public.adoption_verification_requests set token_expires_at = now() - interval '1 minute' where id = (select request_id from j1 where k = 'r1');
update private.secure_tokens set expires_at = now() - interval '1 minute' where target_id = (select request_id from j1 where k = 'r1');
set local role service_role;
create temp table j1_expired as select * from public.expire_adoption_verification_requests(100) e where e.request_id = (select request_id from j1 where k = 'r1');
select is((select guardian_email from j1_expired), 'guardian-a@example.invalid', 'the Guardian notice goes to the requesting account');
select is((select shelter_name || '/' || pet_name from j1_expired), 'Royal Oak Test Shelter/Demo Pet A', 'the notice names the shelter and the pet');
select is((select count(*)::int from public.expire_adoption_verification_requests(100) e where e.request_id = (select request_id from j1 where k = 'r1')),
          0, 'the Guardian notice is queued once');
select lives_ok($$select public.record_adoption_verification_expiry_notice((select request_id from j1 where k = 'r1'), true)$$, 'the notice result is recorded');
reset role;
select is((select status::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r1')), 'expired', 'an unanswered request expires');
select is((select count(*)::int from private.secure_tokens where target_id = (select request_id from j1 where k = 'r1') and revoked_at is null and used_at is null),
          0, 'every unused link is revoked on expiry');
set local role anon;
select is(public.respond_to_adoption_verification((select token from j1 where k = 'r1'), true, '2026-11-01', 'Pat Responder', null, null),
          'unavailable', 'an expired link cannot confirm the adoption');

-------------------------------------------------------------------------------
-- Initial delivery failures: three attempts, then delivery_failed
-------------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into j1(k, request_id) values ('r2', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000001', 'Royal Oak Test Shelter', null, 'bounce@example.invalid', null, null, null, null));
-- Guardian B: phone only, so email outreach never claims it.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into j1(k, request_id) values ('r3', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000002', 'Phone Only Rescue', null, null, '+12485550100', null, null, null));
set constraints all immediate;

reset role;
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id in (select request_id from j1 where k in ('r2', 'r3'));
select is((select string_agg(c.request_id::text, ',') from j1_claim c), (select request_id::text from j1 where k = 'r2'), 'only the request with a shelter email is claimed');
select is((select pet_name from j1_claim), 'Demo Pet A', 'without a pet name at adoption the current pet name is used');
update j1 set token = c.responder_token from j1_claim c where j1.k = 'r2';
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'resend_422'),
          'retry_scheduled', 'a first failed send is retried later');
set local role anon;
select is((select count(*)::int from public.adoption_verification_by_token((select token from j1 where k = 'r2'))), 0, 'an undelivered link is revoked');
reset role;
select is((select status::text from public.adoption_verification_requests where id = (select request_id from j1 where k = 'r2')), 'delivery_failed', 'a failed send shows delivery_failed');

update private.adoption_verification_outreach set retry_after = null where request_id = (select request_id from j1 where k = 'r2');
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r2');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'resend_422'),
          'retry_scheduled', 'a second failed send is retried later');
reset role;
update private.adoption_verification_outreach set retry_after = null where request_id = (select request_id from j1 where k = 'r2');
set local role service_role;
delete from j1_claim;
insert into j1_claim select * from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r2');
select is(public.complete_adoption_verification_outreach((select request_id from j1_claim), (select lease_token from j1_claim), false, 'resend_422'),
          'delivery_failed', 'the third failed send stops automatic delivery');
reset role;
update private.adoption_verification_outreach set retry_after = null where request_id = (select request_id from j1 where k = 'r2');
set local role service_role;
select is((select count(*)::int from public.claim_adoption_verification_outreach(25, 300) c where c.request_id = (select request_id from j1 where k = 'r2')),
          0, 'a request is not claimed after three failed sends');

select * from finish();
rollback;

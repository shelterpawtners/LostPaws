-- #607: the administrator's list of waiting adoption confirmations.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

select ok(not has_function_privilege('anon', 'public.platform_adoption_confirmations()', 'execute')
      and not has_function_privilege('anon', 'public.platform_record_shelter_contact(uuid,text,timestamptz,text)', 'execute'),
  'anonymous callers have no access');

create temp table q(k text primary key, v uuid);
grant select, insert on q to authenticated;
update public.pets set is_demo = false where id = '30000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into q values ('r', public.request_adoption_verification(
  '30000000-0000-0000-0000-000000000001', 'Royal Oak Test Shelter', 'Pat Responder',
  'adoptions@example.invalid', null, null, 'Biscuit', '2026-11-01'));

select throws_ok($$select * from public.platform_adoption_confirmations()$$,
  '42501', 'Platform administrators only', 'a Guardian cannot read the list');
select throws_ok($$select public.platform_record_shelter_contact((select v from q where k = 'r'), 'phone', now())$$,
  '42501', 'Platform administrators only', 'a Guardian cannot record a contact');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select shelter_name || '|' || request_status || '|' || coalesce(contact_method, 'none')
           from public.platform_adoption_confirmations() where request_id = (select v from q where k = 'r')),
  'Royal Oak Test Shelter|submitted|none', 'a waiting request is listed with no contact yet');
select ok((select guardian_email is not null and not reply_review_pending and not evidence_review_pending
           from public.platform_adoption_confirmations() where request_id = (select v from q where k = 'r')),
  'the Guardian can be reached and nothing is ready to review');

select throws_ok($$select public.platform_record_shelter_contact((select v from q where k = 'r'), 'pigeon', now())$$,
  '22023', null, 'the contact method is required');
select throws_ok($$select public.platform_record_shelter_contact((select v from q where k = 'r'), 'phone', now() + interval '1 day')$$,
  '22023', null, 'a future contact time is refused');
select throws_ok($$select public.platform_record_shelter_contact(gen_random_uuid(), 'phone', now())$$,
  'P0002', null, 'an unknown request is refused');
select lives_ok($$select public.platform_record_shelter_contact((select v from q where k = 'r'), 'phone', now(), '  Left a message  ')$$,
  'an administrator records a contact');
select is((select contact_method || '|' || contact_note || '|' || request_status
           from public.platform_adoption_confirmations() where request_id = (select v from q where k = 'r')),
  'phone|Left a message|submitted', 'the contact shows and the status is unchanged');

reset role;
select is((select actor_id from private.audit_events where action = 'adoption_verification_shelter_contacted'
           and target_id = (select v from q where k = 'r')),
  '10000000-0000-0000-0000-000000000005'::uuid, 'the contact is audited with its actor');
update public.pets set is_demo = true where id = '30000000-0000-0000-0000-000000000001';
set local role authenticated;
select is((select count(*)::int from public.platform_adoption_confirmations() where request_id = (select v from q where k = 'r')),
  0, 'demo pets are left out');

reset role;
update public.pets set is_demo = false where id = '30000000-0000-0000-0000-000000000001';
update public.adoption_verification_requests set status = 'canceled' where id = (select v from q where k = 'r');
set local role authenticated;
select is((select count(*)::int from public.platform_adoption_confirmations() where request_id = (select v from q where k = 'r')),
  0, 'closed requests are left out');
select throws_ok($$select public.platform_record_shelter_contact((select v from q where k = 'r'), 'phone', now())$$,
  '23514', 'This request is closed', 'no contact is recorded on a closed request');

select * from finish();
rollback;

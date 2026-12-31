-- #607: invitation limits, review decisions, retention and public addresses.
-- Synthetic data only; everything is rolled back. Personas as in 607_s1_shelter_pets.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Humane Society', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'S1 Other Rescue', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Unverified Shelter', 'active', null, false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'owner', 'active');
create temp table t_pet(k text primary key, id uuid, pet_id uuid, code text);
create temp table t_act(k text primary key, id uuid);
create temp table t_tok(k text primary key, delivery uuid, lease uuid, token text, email text);
grant all on t_pet, t_act, t_tok to authenticated, anon, service_role;
create function pg_temp.sp(p_k text) returns uuid language sql as $$ select id from t_pet where k = p_k $$;
create function pg_temp.act(p_k text) returns uuid language sql as $$ select id from t_act where k = p_k $$;
create function pg_temp.tok(p_k text) returns text language sql as $$ select token from t_tok where k = p_k $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.add(p_k text, p_pet jsonb) returns boolean language plpgsql as $$
begin
  insert into t_pet select p_k, r.shelter_pet_id, r.pet_id, r.certificate_code
  from public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', p_pet) r;
  return true;
end $$;
create function pg_temp.guardian(p_email text default 'adopter-s1@example.invalid') returns jsonb language sql as $$
  select jsonb_build_object('adopter_name', 'Pat Adopter', 'adopter_email', p_email,
    'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested') $$;
create function pg_temp.name(p_k text) returns text language plpgsql as $$
declare r record;
begin
  select * into r from public.name_shelter_pet_guardian(pg_temp.sp(p_k), pg_temp.guardian());
  insert into t_act values (p_k, r.activation_id) on conflict (k) do update set id = excluded.id;
  return r.status || '/' || r.changed;
end $$;
-- One shelter pet as its shelter (or an administrator) sees it.
create function pg_temp.row(p_k text) returns jsonb language sql as $$
  select to_jsonb(l) from public.list_shelter_pets('5a100000-0000-4000-8000-000000000001', p_limit => 200) l
  where l.shelter_pet_id = pg_temp.sp(p_k) $$;
create function pg_temp.claim(p_k text) returns integer language plpgsql as $$
declare n integer;
begin
  insert into t_tok select p_k, c.delivery_id, c.lease_token, c.invitation_token, c.adopter_email
  from public.claim_adoption_activation_deliveries(50, 300) c
  on conflict (k) do update set delivery = excluded.delivery, lease = excluded.lease, token = excluded.token, email = excluded.email;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.done(p_k text, p_ok boolean) returns text language sql as $$
  select public.complete_adoption_activation_delivery(delivery, lease, p_ok) from t_tok where k = p_k $$;
create function pg_temp.accept(p_k text) returns text language sql as $$
  select result || coalesce('/' || conflict_reason, '') from public.accept_adoption_activation(pg_temp.tok(p_k)) $$;
create function pg_temp.lapse(p_k text) returns void language sql security definer as $$
  update private.adoption_activation_deliveries set lease_expires_at = now() - interval '1 second' where activation_id = pg_temp.act(p_k) $$;
create function pg_temp.live_links(p_k text) returns integer language sql security definer as $$
  select count(*)::integer from private.secure_tokens where target_id = pg_temp.act(p_k) and used_at is null and revoked_at is null $$;
create function pg_temp.queue(p_k text, p_name text) returns text language plpgsql as $$
begin
  perform pg_temp.add(p_k, jsonb_build_object('pet_name', p_name, 'species', 'dog')), pg_temp.name(p_k);
  return (select status || '/' || delivery_kind from public.send_adoption_activation(pg_temp.act(p_k)));
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 1. Attempts and links -----------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.queue('a', 'Asha'), 'invited/invitation', 'an invitation is queued');
set local role service_role;
select is(pg_temp.claim('a'), 1, 'the mailer claims it');
create temp table t_first on commit drop as select token from t_tok where k = 'a';
select pg_temp.lapse('a');
select is(pg_temp.claim('a'), 1, 'no result was recorded, so it is claimed again');
select is(pg_temp.tok('a'), (select token from t_first), 'with the same link');
select is(pg_temp.live_links('a'), 1, 'one link is live');
select is(pg_temp.done('a', false), 'retry_scheduled', 'a recorded failure');
select is(pg_temp.claim('a'), 1, 'is tried again');
select isnt(pg_temp.tok('a'), (select token from t_first), 'with a new link');
select is(pg_temp.live_links('a'), 1, 'and still one live');
select pg_temp.lapse('a');
select is(pg_temp.claim('a'), 1, 'a fourth attempt');
select pg_temp.lapse('a');
select is(pg_temp.claim('a'), 1, 'a fifth');
select pg_temp.lapse('a');
select is(pg_temp.claim('a'), 0, 'and no sixth');
set local role authenticated;
select pg_temp.as_user('04');
select ok(pg_temp.row('a') @> '{"invite_status":"email_failed","can_send":true}', 'the shelter sees it failed and can queue it again');
reset role;
select ok((select bool_and(d.lease_token is null) from private.adoption_activation_deliveries d where d.activation_id = pg_temp.act('a')), 'no lease is left');

-- 2. Stop emailing me -----------------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true);
select is(public.stop_adoption_invitation_email(repeat('f', 64)), 'unavailable', 'an unknown link stops nothing');
select is(public.stop_adoption_invitation_email(null), 'unavailable', 'nor does none');
select is(public.stop_adoption_invitation_email(pg_temp.tok('a')), 'stopped', 'the link in the email works signed out');
select is(public.stop_adoption_invitation_email(pg_temp.tok('a')), 'stopped', 'and again');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok(format('select public.send_adoption_activation(%L)', pg_temp.act('a')), '23514', null, 'that address gets no more email');
select lives_ok(format('select public.issue_adoption_signup_code(%L)', pg_temp.act('a')), 'a code can still be handed over');
reset role;
select ok(not exists (select 1 from private.adoption_email_optouts where email_digest ~ '@'), 'only a digest is kept');
delete from private.adoption_email_optouts;
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.queue('b', 'Bo'), 'invited/invitation', 'another invitation is queued');
set local role anon;
select public.stop_adoption_invitation_email(pg_temp.tok('a'));
set local role service_role;
select is(pg_temp.claim('b'), 0, 'a request made after queueing is honored too');
reset role;
select is((select status || '/' || last_error_code from private.adoption_activation_deliveries where activation_id = pg_temp.act('b')), 'failed/email_opted_out', 'and recorded');
delete from private.adoption_email_optouts;

-- 3. Names ----------------------------------------------------------------------------------
insert into private.audit_events(action, target_type, target_id, outcome, context, created_at)
select 'adoption_activation.invitation_queued', 'adoption_activation', pg_temp.act('b'), 'success', '{}', now() - interval '25 hours' from generate_series(1, 60);
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.queue('c', 'Cy'), 'invited/invitation', 'yesterday''s invitations do not count');
select throws_ok($$select pg_temp.add('x', '{"pet_name":"Win at www.example.invalid","species":"dog"}')$$, '22023', null, 'no web address as a pet name');
select throws_ok(format('select public.update_shelter_pet(%L, %L)', pg_temp.sp('c'), '{"pet_name":"prize.example.com/x"}'), '22023', null, 'nor by an edit');
select throws_ok(format('select public.correct_adoption_adopter(%L, %L, %L)', pg_temp.act('c'), 'z@example.invalid', 'Go to https://example.invalid'), '22023', null, 'nor as an adopter name');
reset role;
select ok(not private.has_web_address(n), 'a normal name: ' || n) from unnest(array['Mr. Whiskers', 'J.R. Smith', 'St.Nick', 'Dr.Pepper', 'Zoë O''Neil-Cruz']) n;
select ok(private.has_web_address(n), 'a web address: ' || n) from unnest(array['evil.com', 'EVIL.SHOP now', 'a.co', 'http://x', 'x@y']) n where n <> 'a.co';

-- 4. Who accepts an emailed invitation, and the review --------------------------------------------------------
set local role service_role;
select is(pg_temp.claim('c'), 1, 'the invitation goes out');
select is(pg_temp.done('c', true), 'sent', 'and is sent');
set local role authenticated;
select pg_temp.as_user('02');
select is(pg_temp.accept('c'), 'conflict/email_mismatch', 'a different email address waits for review');
select throws_ok(format('select public.platform_review_adoption_activation(%L, %L, %L)', pg_temp.act('c'), 'approve', 'me'), '42501', null, 'which only an administrator decides');
select pg_temp.as_user('04');
select throws_ok(format('select public.platform_review_adoption_activation(%L, %L, %L)', pg_temp.act('c'), 'approve', 'me'), '42501', null, 'not the shelter');
select pg_temp.as_user('05');
select throws_ok(format('select public.platform_review_adoption_activation(%L, %L, %L)', pg_temp.act('c'), 'approve', ' '), '22023', null, 'with a note');
select is((select status from public.platform_review_adoption_activation(pg_temp.act('c'), 'approve', 'Spoke to the shelter')), 'invited', 'approved');
select throws_ok(format('select public.platform_review_adoption_activation(%L, %L, %L)', pg_temp.act('c'), 'approve', 'again'), '23514', null, 'once');
select pg_temp.as_user('01');
select is(pg_temp.accept('c'), 'conflict/email_mismatch', 'the approval is for that person only');
select pg_temp.as_user('05');
select is((select status from public.platform_review_adoption_activation(pg_temp.act('c'), 'decline', 'Not the adopter')), 'withdrawn', 'declined');
select pg_temp.as_user('04');
select is(pg_temp.queue('d', 'Dot'), 'invited/invitation', 'another pet');
select ok(pg_temp.name('c') = 'staged/true', 'and the declined one can be offered again');
set local role service_role;
select is(pg_temp.claim('d'), 1, 'sent');
select pg_temp.done('d', true);
set local role authenticated;
select pg_temp.as_user('02');
select is(pg_temp.accept('d'), 'conflict/email_mismatch', 'review again');
select pg_temp.as_user('05');
select public.platform_review_adoption_activation(pg_temp.act('d'), 'approve', 'Confirmed');
select pg_temp.as_user('02');
select is(pg_temp.accept('d'), 'accepted', 'the approved person accepts with the same link');
reset role;
update auth.users set email = 'adopter-s1@example.invalid' where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.as_user('04');
select public.send_adoption_activation(pg_temp.act('c'));
set local role service_role;
select is(pg_temp.claim('c'), 1, 'a new invitation');
select pg_temp.done('c', true);
set local role authenticated;
select pg_temp.as_user('01');
select is((select adopted from public.public_sheltercard((select code from t_pet where k = 'c'))), false, 'the public card is not an adoption yet');
select is(pg_temp.accept('c'), 'accepted', 'the invited address needs no review');
select is((select status || '/' || adopted from public.public_sheltercard((select code from t_pet where k = 'c'))), 'certified/true', 'and says so after');

-- 5. Adoptable, retention ---------------------------------------------------------------------------------------
select pg_temp.as_user('04');
select pg_temp.add('e', '{"pet_name":"Eli","species":"dog","microchip_number":"985112000000977"}');
reset role;
create temp table t_stmt on commit drop as select version from private.shelter_certification_statements where is_active limit 1;
grant select on t_stmt to authenticated;
set local role authenticated;
select pg_temp.as_user('04');
select public.certify_shelter_pet(pg_temp.sp('e'), (select version from t_stmt));
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp('e'), true)), true, 'certified and adoptable');
select public.update_shelter_pet(pg_temp.sp('e'), '{"breed":"Boxer"}');
reset role;
select ok((select adoptable_at is null and adoptable_by is null from private.shelter_pets where id = pg_temp.sp('e')), 'changed facts take it down');
set local role authenticated;
select pg_temp.as_user('04');
select public.certify_shelter_pet(pg_temp.sp('e'), (select version from t_stmt));
select is((select changed from public.set_shelter_pet_adoptable(pg_temp.sp('e'), true)), true, 'until it is certified again');
select public.withdraw_shelter_pet(pg_temp.sp('e'), 'Transferred');
reset role;
select private.run_adoption_retention();
select isnt((select microchip_number from private.shelter_pets where id = pg_temp.sp('e')), null, 'a withdrawn pet keeps its microchip for 90 days');
update private.shelter_pets set custody_ended_at = now() - interval '91 days' where id = pg_temp.sp('e');
select private.run_adoption_retention();
select is((select microchip_number from private.shelter_pets where id = pg_temp.sp('e')), null, 'and not after');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok('select public.purge_adoption_activations()', '42501', null, 'a shelter cannot run retention');
select pg_temp.as_user('05');
select lives_ok('select public.purge_adoption_activations()', 'an administrator can');

-- 6. Daily limit --------------------------------------------------------------------------------------------------
reset role;
insert into private.audit_events(action, target_type, target_id, outcome, context)
select 'adoption_activation.invitation_queued', 'adoption_activation', pg_temp.act('b'), 'success', '{}' from generate_series(1, 50);
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$select pg_temp.queue('f', 'Fay')$$, '23514', null, 'the shelter reaches its daily limit');

-- 7. Grants ----------------------------------------------------------------------------------------------------------
reset role;
select ok(not has_function_privilege('anon', 'public.platform_review_adoption_activation(uuid,text,text)', 'execute'), 'visitors cannot call the review command');
select ok(not has_table_privilege('authenticated', 'private.adoption_email_links', 'select') and not has_table_privilege('authenticated', 'private.adoption_email_optouts', 'select'),
  'the email tables are private');

select * from finish();
rollback;

-- CL-07 (#442, J2): shelter adoption activation, manual source path.
-- Synthetic, non-demo data only; everything is rolled back. Writes made as a
-- signed-in caller are followed by `set constraints all immediate`.
-- Personas (seed): A 10..01, B 10..02, partner 10..03, shelter admin 10..04,
-- platform admin 10..05, business owner 10..06, second shelter member 10..07.
begin;
create extension if not exists pgtap with schema extensions;
select plan(89);

set local role postgres;

-- These adoptions have their paperwork; 607_adoption_paperwork_and_confirmation.sql tests that rule.
create function pg_temp.with_paperwork() returns trigger language plpgsql security definer as $$
begin
  new.paperwork_path := 'shelter/' || new.shelter_organization_id || '/' || new.id || '/' || gen_random_uuid() || '.pdf';
  new.paperwork_uploaded_at := clock_timestamp();
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', new.paperwork_path);
  return new;
end $$;
create trigger t_with_paperwork before insert on private.adoption_activations
  for each row execute function pg_temp.with_paperwork();
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('c7000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'CL07 Humane Society', 'active', false),
  ('c7000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'CL07 Other Rescue', 'active', false),
  ('c7000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'CL07 Suspended Shelter', 'suspended', false),
  ('c7000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'CL07 Shop', 'active', false);
-- OT-1: acting as a shelter needs a platform-verified shelter.
update public.organizations set verified_at = now() where id in ('c7000000-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000002');
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('c7000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('c7000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('c7000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('c7000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('c7000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('c7000000-0000-4000-8000-000000000004', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
-- A owns Chip (microchip 985112000000001); B owns Bolt (microchip 985112000000002).
insert into public.pets(id, created_by, name, species) values
  ('c7100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Chip', 'dog'),
  ('c7100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'Bolt', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  ('c7100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 year', 'onboarding'),
  ('c7100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'primary', 'active', now() - interval '1 year', 'onboarding');
insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by) values
  ('c7100000-0000-4000-8000-000000000001', 'microchip', '985 112 000 000 001', 'guardian_entered', '10000000-0000-0000-0000-000000000001'),
  ('c7100000-0000-4000-8000-000000000002', 'microchip', '985112000000002', 'guardian_entered', '10000000-0000-0000-0000-000000000002');

create temp table t_ids(k text primary key, v uuid);
create temp table t_tok(k text primary key, delivery uuid, lease uuid, token text);
create temp table t_res(k text primary key, v text);
grant all on t_ids, t_tok, t_res to authenticated, anon, service_role;

create function pg_temp.id(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
create function pg_temp.tok(p_k text) returns text language sql as $$ select token from t_tok where k = p_k $$;
create function pg_temp.payload(p_adoption text, p_animal text default null, p_chip text default null,
                                p_email text default 'adopter-j2@example.invalid') returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('source_adoption_id', p_adoption, 'source_animal_id', p_animal,
    'adopter_email', p_email, 'adopter_name', 'Pat Adopter', 'pet_name', 'Biscuit', 'species', 'Dog',
    'breed', 'Beagle mix', 'sex', 'female', 'approximate_birth_date', '2024-03-01', 'microchip_number', p_chip,
    'adoption_date', to_char(current_date - 3, 'YYYY-MM-DD'), 'consent_basis', 'adoption_agreement')) $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
-- Claim every due delivery (run as service_role); key each by its t_ids key plus a suffix.
create function pg_temp.claim_all(p_suffix text) returns integer language plpgsql as $$
declare n integer;
begin
  insert into t_tok select i.k || p_suffix, c.delivery_id, c.lease_token, c.invitation_token
  from public.claim_adoption_activation_deliveries(50, 300) c join t_ids i on i.v = c.activation_id
  on conflict (k) do update set delivery = excluded.delivery, lease = excluded.lease, token = excluded.token;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.sent(p_k text) returns boolean language sql as $$
  select public.complete_adoption_activation_delivery(delivery, lease, true) = 'sent' from t_tok where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- Offer for the IF-05 preview (certified only).
set local role authenticated;
select pg_temp.as_user('06');
do $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('c7000000-0000-4000-8000-000000000004', 'pets',
    '{"title":"Adopter gift","summary":"S","terms":"T","redemption_instructions":"Ask","standard_price_minor":5000,"scope":{"kind":"all"},
      "reward_form":"certified_only","open_ended":true,
      "benefits":{"certified":{"kind":"free_item","reward_quantity":1,"free_item_label":"Treat"}}}');
  insert into t_ids values ('offer', (select offer_id from public.offer_versions where id = v));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
set constraints all immediate;

-- 1. Privileges and privacy ---------------------------------------------------------------------------
reset role;
select ok(not has_function_privilege('anon', 'public.record_adoption_activation(uuid,jsonb)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.accept_adoption_activation(text,uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.preview_adoption_activation(text)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.list_adoption_activations(uuid,text)', 'EXECUTE'),
  'anonymous callers cannot use any activation command');
select ok(not has_function_privilege('authenticated', 'public.claim_adoption_activation_deliveries(integer,integer)', 'EXECUTE')
      and not has_function_privilege('authenticated', 'public.complete_adoption_activation_delivery(uuid,uuid,boolean,text)', 'EXECUTE')
      and has_function_privilege('service_role', 'public.claim_adoption_activation_deliveries(integer,integer)', 'EXECUTE'),
  'only the service role claims and completes deliveries');
select ok(not has_table_privilege('authenticated', 'private.adoption_activations', 'SELECT')
      and not has_table_privilege('anon', 'private.adoption_activations', 'SELECT')
      and not has_table_privilege('authenticated', 'private.adoption_activation_deliveries', 'SELECT'),
  'no client reads activations or deliveries directly');

-- 2. Who may record -------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('01');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('X-1'))$$,
  '42501', null, 'a non-member cannot record an adoption');
select pg_temp.as_user('06');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000004', pg_temp.payload('X-1'))$$,
  '42501', null, 'a business member cannot record an adoption for a business');
select pg_temp.as_user('04');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000003', pg_temp.payload('X-1'))$$,
  '42501', null, 'a suspended shelter cannot record an adoption');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('X-1') || '{"vaccines":"rabies"}')$$,
  '22023', null, 'clinical or any unlisted field is refused');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('X-1') || '{"consent_basis":"marketing"}')$$,
  '22023', 'Unknown consent basis', 'the consent basis must be in the placeholder value set');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
    pg_temp.payload('X-1') || jsonb_build_object('adoption_date', to_char(current_date + 1, 'YYYY-MM-DD')))$$,
  '22023', null, 'an adoption date in the future is refused');
select throws_ok($$select public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('X-1', null, null, 'not-an-email'))$$,
  '22023', null, 'an invalid adopter email is refused');

-- 3. Record, idempotent re-send -------------------------------------------------------------------------
insert into t_ids select 'a1', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-1', 'A-100', '985-112-000-000-555'));
set constraints all immediate;
select is((select status || '/' || changed from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-1', 'A-100', '985-112-000-000-555'))), 'staged/false', 'the same row sent again changes nothing');
select is((select count(*)::integer from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')),
  1, 're-sending the same adoption id keeps one row');
select is((select activation_id::text || '/' || changed from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-1', 'A-100', '985-112-000-000-555') || '{"pet_name":"Biscuit Jr"}')),
  pg_temp.id('a1')::text || '/true', 'a changed field is recorded while staged, on the same row');
set constraints all immediate;
select is((select pet_name || '/' || microchip_number || '/' || species from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')
           where activation_id = pg_temp.id('a1')), 'Biscuit Jr/985112000000555/dog', 'the list shows the updated, normalized fields');
select is((select adopter_email from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')
           where activation_id = pg_temp.id('a1')), 'adopter-j2@example.invalid', 'the recording shelter sees the adopter''s email');

-- 4. Cross-shelter isolation ----------------------------------------------------------------------------
select pg_temp.as_user('03');
select throws_ok($$select * from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'another shelter cannot list this shelter''s activations');
select throws_ok(format('select public.send_adoption_activation(%L)', pg_temp.id('a1')),
  '42501', null, 'another shelter cannot send this shelter''s invitation');
select throws_ok(format('select public.withdraw_adoption_activation(%L, %L)', pg_temp.id('a1'), 'x'),
  '42501', null, 'another shelter cannot withdraw this shelter''s activation');
insert into t_ids select 'other', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000002',
  pg_temp.payload('ADOPT-1', 'A-100'));
set constraints all immediate;
select isnt(pg_temp.id('other'), pg_temp.id('a1'), 'the same adoption and animal ids at another shelter are a separate row');
select is((select count(*)::integer from public.list_adoption_activations('c7000000-0000-4000-8000-000000000002')), 1,
  'each shelter lists only its own activations');
select pg_temp.as_user('06');
select throws_ok($$select * from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'a business cannot read activations');
select pg_temp.as_user('01');
select throws_ok($$select * from public.list_adoption_activations(null)$$, '42501', null,
  'only administrators read the review list');
select pg_temp.as_user('05');
select is((select count(*)::integer from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')), 1,
  'a platform administrator can read a shelter''s list');

-- 5. Send, deliver, remind ------------------------------------------------------------------------------
select pg_temp.as_user('07');
select is((select status || '/' || delivery_kind || '/' || changed from public.send_adoption_activation(pg_temp.id('a1'))),
  'invited/invitation/true', 'any active member queues the invitation');
set constraints all immediate;
select is((select changed from public.send_adoption_activation(pg_temp.id('a1'))), false, 'sending again before delivery changes nothing');
select is((select status || '/' || changed from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-1', 'A-100', '985112000000555') || '{"pet_name":"Changed"}')), 'invited/false',
  'after sending, a re-sent row no longer changes fields');

set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select is(pg_temp.claim_all('-bad'), 1, 'the mailer claims the due invitation');
select is((select count(*)::integer from public.claim_adoption_activation_deliveries(50, 300) where activation_id = pg_temp.id('a1')), 0,
  'a leased delivery is not claimed twice');
select is((select public.complete_adoption_activation_delivery(delivery, lease, false, 'Provider Said: No!') from t_tok where k = 'a1-bad'),
  'retry_scheduled', 'a reported failure releases the lease for retry');
select is(public.complete_adoption_activation_delivery(gen_random_uuid(), gen_random_uuid(), false, null),
  'stale_lease', 'an unknown or stale lease changes nothing');
select is(pg_temp.claim_all(''), 1, 'a failed delivery is claimed again, with a new token');
select ok(pg_temp.sent('a1'), 'the mailer marks it sent');
select ok(not pg_temp.sent('a1'), 'a delivery is marked sent once');
reset role;
select ok((select t.revoked_at is not null from private.secure_tokens t
           where t.token_digest = private.cl07_token_digest(pg_temp.tok('a1-bad'))), 'the failed attempt''s token is revoked');
select ok((select count(*) = 1 from private.audit_events e where e.target_id = pg_temp.id('a1')
           and e.context ->> 'error_code' = 'transport_failed'), 'an unsafe provider error code is kept only as transport_failed');
select ok((select count(*) = 0 from private.secure_tokens t where t.token_digest in (pg_temp.tok('a1'), pg_temp.tok('a1-bad'))),
  'raw tokens are never stored, only their digests');
select ok((select invited_at is not null and expires_at between now() + interval '29 days 23 hours' and now() + interval '30 days 1 minute'
           from private.adoption_activations where id = pg_temp.id('a1')), 'delivery starts the 30-day invitation');

set local role authenticated;
select pg_temp.as_user('04');
select is((select delivery_kind || '/' || changed from public.send_adoption_activation(pg_temp.id('a1'))), 'reminder/true',
  'after delivery, sending again queues the reminder');
set local role service_role;
select is(pg_temp.claim_all('-rem'), 1, 'the mailer claims the reminder');
select ok(pg_temp.sent('a1-rem'), 'the reminder is sent');
set local role authenticated;
select pg_temp.as_user('04');
select is((select delivery_kind || '/' || changed from public.send_adoption_activation(pg_temp.id('a1'))), 'reminder/false',
  'at most one reminder');
select ok((select reminder_sent_at is not null and not can_remind from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001')
           where activation_id = pg_temp.id('a1')), 'the list shows the reminder was sent');

-- 6. Preview and accept: one pet, one primary guardianship, one verified record, certified ------------------
-- An emailed link needs the address it was sent to (607_adoption_invitation_limits_and_review covers a different one).
reset role;
update auth.users set email = 'adopter-j2@example.invalid' where id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
select pg_temp.as_user('02');
select is((select availability || '/' || shelter_name || '/' || pet_name from public.preview_adoption_activation(pg_temp.tok('a1'))),
  'open/CL07 Humane Society/Biscuit Jr', 'the invitee previews the shelter and pet');
select is((select count(*)::integer from public.preview_adoption_activation(repeat('f', 64))), 0, 'an unknown token previews nothing');
select results_eq(format('select result from public.accept_adoption_activation(%L)', pg_temp.tok('a1')),
  $$values ('accepted'::text)$$, 'B accepts with the invited email');
set constraints all immediate;
reset role;
insert into t_ids select 'pet1', resulting_pet_id from private.adoption_activations where id = pg_temp.id('a1');
select is((select count(*)::integer from public.pets where created_by = '10000000-0000-0000-0000-000000000002' and name = 'Biscuit Jr'), 1,
  'exactly one pet is created');
select is((select string_agg(relationship || ':' || guardian_id || ':' || start_reason, ',') from public.guardianships
           where pet_id = pg_temp.id('pet1')),
  'primary:10000000-0000-0000-0000-000000000002:shelter_activation', 'exactly one primary guardianship, created by the server');
select is((select count(*)::integer || '/' || min(first_verification_path) || '/' || min(shelter_organization_id::text)
           from public.pet_adoption_records where pet_id = pg_temp.id('pet1') and record_status = 'verified'),
  '1/shelter_record/c7000000-0000-4000-8000-000000000001', 'exactly one verified adoption record, from the shelter record');
select is((select s.verification_path || '/' || s.provenance_code || '/' || (s.adoption_activation_id = pg_temp.id('a1'))
           from public.pet_adoption_record_sources s where s.pet_id = pg_temp.id('pet1')),
  'shelter_record/shelter_verified/true', 'the source row carries shelter_verified provenance and the activation');
select is((select external_identifier from public.pet_external_identifiers where pet_id = pg_temp.id('pet1')),
  'c7000000-0000-4000-8000-000000000001:A-100', 'the shelter animal id is linked, namespaced by shelter');
select is((select identifier_value || '/' || provenance_code from public.pet_identifiers where pet_id = pg_temp.id('pet1')),
  '985112000000555/shelter_entered', 'the microchip is added as shelter-entered');
select is((select adopter_email || '|' || responder_account_email from private.adoption_activations where id = pg_temp.id('a1')),
  'adopter-j2@example.invalid|adopter-j2@example.invalid', 'both the invited and the accepting account emails are recorded');
select is((select reason from private.if05_certification(pg_temp.id('pet1'), '10000000-0000-0000-0000-000000000002', 'pets', false)),
  'certified', 'IF-05 certifies the activated pet');
set local role authenticated;
select pg_temp.as_user('02');
select is((select tier || '/' || reason from public.preview_offer_claim(pg_temp.id('offer')) where pet_id = pg_temp.id('pet1')),
  'certified/certified', 'IF-05 previews the activated pet as certified on a certified-only offer');

-- 7. Token single use -----------------------------------------------------------------------------------
select is((select result from public.accept_adoption_activation(pg_temp.tok('a1'))), 'already_accepted', 'accepting again is idempotent');
select is((select availability from public.preview_adoption_activation(pg_temp.tok('a1'))), 'closed', 'a used token previews as closed');
select pg_temp.as_user('01');
select is((select result from public.accept_adoption_activation(pg_temp.tok('a1'))), 'unavailable', 'a used token does not work for anyone else');
select is((select result from public.decline_adoption_activation(pg_temp.tok('a1'))), 'unavailable', 'a used token cannot decline');
select is((select result from public.accept_adoption_activation(pg_temp.tok('a1-rem'))), 'unavailable',
  'the reminder''s token closed with the acceptance');

-- 8. Conflicts ------------------------------------------------------------------------------------------
select pg_temp.as_user('04');
select is((select status from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-2', 'A-100'))),
  'conflict', 'an animal id already linked to a pet is a conflict at recording, never a second pet');
select is((select status from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001') where source_adoption_id = 'ADOPT-2'),
  'conflict', 'the shelter sees the conflict in its own list');
select pg_temp.as_user('05');
select is((select conflict_reason from public.list_adoption_activations(null) where source_adoption_id = 'ADOPT-2'),
  'existing_external_id', 'the conflict waits for platform review');

-- Two open adoptions of the same animal: S1 (#607) stops the second when it is recorded.
select pg_temp.as_user('04');
insert into t_ids select 'x1', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-3', 'A-300'));
insert into t_ids select 'x2', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-4', 'A-300'));
select public.send_adoption_activation(pg_temp.id('x1'));
select is((select status || '/' || conflict_reason from public.list_adoption_activations('c7000000-0000-4000-8000-000000000001') where activation_id = pg_temp.id('x2')),
  'conflict/existing_external_id', 'a second open adoption of the same animal is a conflict at once');
-- A's own Chip carries this microchip; B's Bolt carries another.
insert into t_ids select 'chip', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-5', null, '985112000000001', p_email => 'guardian-a@example.invalid'));
insert into t_ids select 'bolt', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001',
  pg_temp.payload('ADOPT-6', null, '985112000000002', p_email => 'guardian-a@example.invalid'));
insert into t_ids select 'self', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-7'));
insert into t_ids select 'decl', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-8'));
insert into t_ids select 'wd', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-9'));
insert into t_ids select 'exp', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-10'));
select public.send_adoption_activation(v) from t_ids where k in ('chip', 'bolt', 'self', 'decl', 'wd', 'exp');
set constraints all immediate;
set local role service_role;
select is(pg_temp.claim_all(''), 7, 'the mailer claims the seven queued invitations');
select ok(bool_and(pg_temp.sent(k)), 'and marks each sent') from t_ids where k in ('x1', 'chip', 'bolt', 'self', 'decl', 'wd', 'exp');

set local role authenticated;
select pg_temp.as_user('02');
select is((select result from public.accept_adoption_activation(pg_temp.tok('x1'))), 'accepted', 'B accepts the first adoption of A-300');
select pg_temp.as_user('01');
select is((select link_candidate_pet_ids from public.preview_adoption_activation(pg_temp.tok('chip'))),
  array['c7100000-0000-4000-8000-000000000001']::uuid[], 'the accept screen can offer A''s own pet with the same microchip');
select results_eq(format('select result, pet_id from public.accept_adoption_activation(%L, %L)', pg_temp.tok('chip'), 'c7100000-0000-4000-8000-000000000001'),
  $$values ('accepted'::text, 'c7100000-0000-4000-8000-000000000001'::uuid)$$, 'A links the existing pet: nothing merges without that choice');
set constraints all immediate;
select throws_ok(format('select public.accept_adoption_activation(%L, %L)', pg_temp.tok('bolt'), 'c7100000-0000-4000-8000-000000000002'),
  '42501', null, 'A cannot link someone else''s pet');
select results_eq(format('select result, conflict_reason from public.accept_adoption_activation(%L)', pg_temp.tok('bolt')),
  $$values ('conflict'::text, 'other_guardian'::text)$$, 'a pet with a different active primary Guardian is a conflict, with no access');
select pg_temp.as_user('04');
select results_eq(format('select result, conflict_reason from public.accept_adoption_activation(%L)', pg_temp.tok('self')),
  $$values ('conflict'::text, 'recorder_is_invitee'::text)$$, 'the member who recorded an adoption cannot accept it');
set constraints all immediate;
reset role;
select is((select count(*)::integer from public.pets where id <> 'c7100000-0000-4000-8000-000000000001'
           and id in (select resulting_pet_id from private.adoption_activations where id in (pg_temp.id('x2'), pg_temp.id('bolt'), pg_temp.id('self')))),
  0, 'no conflict creates a pet');
select is((select count(*)::integer from public.guardianships where pet_id = 'c7100000-0000-4000-8000-000000000002'), 1,
  'no conflict grants access to the other Guardian''s pet');
select is((select count(*)::integer from public.pet_adoption_records where pet_id = 'c7100000-0000-4000-8000-000000000001' and record_status = 'verified'),
  1, 'the linked pet has one verified adoption record');

-- 9. Decline, withdraw, expiry, membership ----------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('01');
select is((select result from public.decline_adoption_activation(pg_temp.tok('decl'))), 'declined', 'the invitee declines');
select is((select result from public.accept_adoption_activation(pg_temp.tok('decl'))), 'unavailable', 'a declined invitation cannot be accepted');
select pg_temp.as_user('04');
select is((select status || '/' || changed from public.withdraw_adoption_activation(pg_temp.id('wd'), 'Entered in error')),
  'withdrawn/true', 'the shelter withdraws an invitation');
select pg_temp.as_user('01');
select is((select result from public.accept_adoption_activation(pg_temp.tok('wd'))), 'unavailable', 'a withdrawn invitation cannot be accepted');
-- Withdrawn while the mailer holds the lease.
select pg_temp.as_user('04');
insert into t_ids select 'leased', activation_id from public.record_adoption_activation('c7000000-0000-4000-8000-000000000001', pg_temp.payload('ADOPT-11'));
select public.send_adoption_activation(pg_temp.id('leased'));
set local role service_role;
select pg_temp.claim_all('');
set local role authenticated;
select pg_temp.as_user('04');
select public.withdraw_adoption_activation(pg_temp.id('leased'), 'Adopter asked us not to');
set constraints all immediate;
set local role service_role;
select is((select public.complete_adoption_activation_delivery(delivery, lease, true) from t_tok where k = 'leased'),
  'state_changed', 'a delivery completed after a withdrawal reports state_changed');
set local role authenticated;
reset role;
update private.adoption_activations set expires_at = now() - interval '1 minute' where id = pg_temp.id('exp');
set local role authenticated;
select pg_temp.as_user('01');
select is((select availability from public.preview_adoption_activation(pg_temp.tok('exp'))), 'expired', 'an expired invitation previews as expired');
select is((select result from public.accept_adoption_activation(pg_temp.tok('exp'))), 'expired', 'an expired token cannot be accepted');
set constraints all immediate;
select is((select result from public.accept_adoption_activation(pg_temp.tok('exp'))), 'unavailable', 'and it stays closed');

reset role;
update public.organization_memberships set status = 'revoked'
where organization_id = 'c7000000-0000-4000-8000-000000000001' and user_id = '10000000-0000-0000-0000-000000000007';
set local role authenticated;
select pg_temp.as_user('07');
select throws_ok(format('select public.send_adoption_activation(%L)', pg_temp.id('x2')), '42501', null,
  'a member whose membership ended cannot send');
reset role;
update public.organizations set status = 'suspended' where id = 'c7000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.as_user('03');
select throws_ok(format('select public.send_adoption_activation(%L)', pg_temp.id('other')), '42501', null,
  'a shelter that is no longer active cannot send');

-- 10. Retention -----------------------------------------------------------------------------------------
select throws_ok($$select * from public.purge_adoption_activations()$$, '42501', null, 'only the service role or an administrator purges');
reset role;
update private.adoption_activations set created_at = now() - interval '91 days' where id = pg_temp.id('decl');
update private.adoption_activations set accepted_at = now() - interval '91 days' where id = pg_temp.id('a1');
set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select results_eq($$select purged_count, contact_cleared_count from public.purge_adoption_activations()$$,
  $$values (1, 1)$$, 'purge clears one old unaccepted and one old accepted activation');
reset role;
select is((select status || '/' || coalesce(adopter_email, '-') || '/' || coalesce(adopter_name, '-') from private.adoption_activations where id = pg_temp.id('decl')),
  'purged/-/-', 'an unaccepted activation past retention is purged and its contact data cleared');
select is((select status || '/' || coalesce(adopter_email, '-') || '/' || (resulting_pet_id = pg_temp.id('pet1'))
           from private.adoption_activations where id = pg_temp.id('a1')),
  'accepted/-/true', 'an accepted activation keeps its provenance and drops contact data');
select is((select reason from private.if05_certification(pg_temp.id('pet1'), '10000000-0000-0000-0000-000000000002', 'pets', false)),
  'certified', 'purging contact data leaves the certification intact');

select * from finish();
rollback;

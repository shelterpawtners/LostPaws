-- #607 packet S1: shelter pets, from shelter entry to the Guardian.
-- Synthetic, non-demo data only; everything is rolled back. Writes made as a
-- signed-in caller are followed by `set constraints all immediate`.
-- Personas (seed): A 10..01, B 10..02, partner 10..03, shelter admin 10..04,
-- platform admin 10..05, business owner 10..06, second shelter member 10..07.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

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
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Humane Society', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'S1 Other Rescue', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Unverified Shelter', 'active', null, false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'owner', 'active');
-- A already has Chip, with a microchip.
insert into public.pets(id, created_by, name, species) values
  ('5a110000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Chip', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  ('5a110000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 year', 'onboarding');
insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by) values
  ('5a110000-0000-4000-8000-000000000001', 'microchip', '985112000000901', 'guardian_entered', '10000000-0000-0000-0000-000000000001');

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
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 1. Who may do what ------------------------------------------------------------------------------------
select is((select count(*)::integer from unnest(array['add_shelter_pet(uuid,jsonb,jsonb,uuid)', 'update_shelter_pet(uuid,jsonb)',
    'save_shelter_pet_report_card(uuid,jsonb)', 'certify_shelter_pet(uuid,text,jsonb)', 'set_shelter_pet_adoptable(uuid,boolean)',
    'name_shelter_pet_guardian(uuid,jsonb)', 'correct_adoption_adopter(uuid,text,text)', 'withdraw_shelter_pet(uuid,text)',
    'list_shelter_pets(uuid,text,text,text,integer,integer)']) f
  where has_function_privilege('anon', 'public.' || f, 'EXECUTE') or not has_function_privilege('authenticated', 'public.' || f, 'EXECUTE')),
  0, 'only signed-in callers reach the shelter pet commands');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname like 's1\_%'
    and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'))),
  0, 'no client calls the private helpers');
select is((select count(*)::integer from unnest(array['shelter_pets', 'shelter_pet_certifications', 'shelter_certification_statements']) t
  where has_table_privilege('authenticated', 'private.' || t, 'SELECT') or has_table_privilege('anon', 'private.' || t, 'SELECT')),
  0, 'no client reads the shelter tables directly');

set local role authenticated;
select pg_temp.as_user('01');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"X","species":"dog"}')$$,
  '42501', null, 'a non-member cannot add a pet');
select pg_temp.as_user('04');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000003', '{"pet_name":"X","species":"dog"}')$$,
  '42501', null, 'an unverified shelter cannot add a pet');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"X","species":"dog","vaccines":"rabies"}')$$,
  '22023', null, 'clinical or unlisted fields are refused');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"X","species":"dog","adopter_email":"a@example.invalid"}')$$,
  '22023', null, 'adopter data does not belong on the pet');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"species":"dog"}')$$,
  '22023', null, 'a pet needs a name');

-- 2. Entry creates the pet, its card and custody, with no Guardian ----------------------------------------
select pg_temp.as_user('07');
select ok(pg_temp.add('juno', '{"pet_name":"Juno","species":"Dog","breed":"Hound mix","sex":"female","source_animal_id":"S1-1","microchip_number":"985-112-000-000-911"}'),
  'any active member adds a pet');
set constraints all immediate;
select results_eq($$select status, shelter_name, pet_name from public.public_sheltercard((select code from t_pet where k = 'juno'))$$,
  $$values ('certified'::text, 'S1 Humane Society'::text, 'Juno'::text)$$, 'the ShelterCARD stands from the moment of entry');
select is((select certified from public.verify_pawsport_certificate((select code from t_pet where k = 'juno'))), true, 'the QR check agrees');
select is(pg_temp.row('juno') ->> 'pet_status', 'draft', 'a new pet is a draft');
select is(pg_temp.row('juno') ->> 'invite_status', null, 'with no invitation');
select ok(pg_temp.row('juno') ->> 'pawsport_number' ~ '^SP[0-9]{7}$', 'and a card number');
select is((select count(*)::integer from public.pets where id = (select pet_id from t_pet where k = 'juno')), 0,
  'staff hold no direct access to the pet row, not even who added it');
reset role;
select is((select count(*)::integer from public.guardianships g where g.pet_id = (select pet_id from t_pet where k = 'juno')), 0, 'no Guardian yet');
select is((select count(*)::integer from public.pet_adoption_records r where r.pet_id = (select pet_id from t_pet where k = 'juno')), 0,
  'no adoption is claimed before one happens');
select is((select c.shelter_organization_id from public.pawsport_certificates c where c.certificate_code = (select code from t_pet where k = 'juno')),
  '5a100000-0000-4000-8000-000000000001'::uuid, 'the card is tied to the shelter');
select is((select identifier_value || '/' || provenance_code from public.pet_identifiers where pet_id = (select pet_id from t_pet where k = 'juno')),
  '985112000000911/shelter_entered', 'the microchip is recorded as shelter-entered');

set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$select public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"Twin","species":"dog","source_animal_id":"S1-1"}')$$,
  '23505', null, 'the same animal id is not entered twice');
select is((select count(distinct r.shelter_pet_id)::text || '/' || count(*) filter (where r.changed) from (
    select * from public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"Echo","species":"cat"}', null, '5a1e0000-0000-4000-8000-000000000001')
    union all
    select * from public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', '{"pet_name":"Echo","species":"cat"}', null, '5a1e0000-0000-4000-8000-000000000001')) r),
  '1/1', 'a retried request adds one pet');

-- 3. Edit, report card, certify, adoptable -----------------------------------------------------------------
select pg_temp.as_user('03');
select throws_ok(format('select public.update_shelter_pet(%L, %L)', pg_temp.sp('juno'), '{"pet_name":"Mine"}'), '42501', null, 'another shelter cannot edit');
select throws_ok(format('select public.save_shelter_pet_report_card(%L, %L)', pg_temp.sp('juno'), '{}'), '42501', null, 'or write the report card');
select throws_ok(format('select public.certify_shelter_pet(%L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1'), '42501', null, 'or certify');
select throws_ok(format('select public.set_shelter_pet_adoptable(%L, true)', pg_temp.sp('juno')), '42501', null, 'or advertise');
select throws_ok(format('select public.name_shelter_pet_guardian(%L, pg_temp.guardian())', pg_temp.sp('juno')), '42501', null, 'or name a Guardian');
select throws_ok(format('select public.withdraw_shelter_pet(%L, %L)', pg_temp.sp('juno'), 'x'), '42501', null, 'or withdraw');
select throws_ok($$select * from public.list_shelter_pets('5a100000-0000-4000-8000-000000000001')$$, '42501', null, 'or list');
select pg_temp.as_user('04');
select is((select changed from public.save_shelter_pet_report_card(pg_temp.sp('juno'), '{"energy_level":"high"}')), true, 'a partial report card is saved as a draft');
select throws_ok(format('select public.set_shelter_pet_adoptable(%L, true)', pg_temp.sp('juno')), '23514', null, 'a pet is certified before it is advertised');
select throws_ok(format('select public.certify_shelter_pet(%L, %L)', pg_temp.sp('juno'), 'made-up'), '22023', null, 'the statement version must exist');
select throws_ok(format('select public.certify_shelter_pet(%L, %L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1', '[{"fact":"diagnosis","reported_on":"2026-12-01"}]'),
  '22023', null, 'medical history is not a health fact');
select throws_ok(format('select public.certify_shelter_pet(%L, %L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1', '[{"fact":"rabies_vaccine"}]'),
  '22023', null, 'a health fact needs its date');
select throws_ok(format('select public.certify_shelter_pet(%L, %L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1',
    jsonb_build_array(jsonb_build_object('fact', 'rabies_vaccine', 'reported_on', (current_date + 1)::text))),
  '22023', null, 'which is not in the future');
select throws_ok(format('select public.certify_shelter_pet(%L, %L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1',
    '[{"fact":"rabies_vaccine","reported_on":"2026-12-01","note":"ill"}]'), '22023', null, 'and carries no free text');
select is((select health_facts from public.certify_shelter_pet(pg_temp.sp('juno'), 'shelter-pet-v1', '[{"fact":"rabies_vaccine","reported_on":"2026-12-01"}]')),
  '[{"fact":"rabies_vaccine","reported_on":"2026-12-01"}]'::jsonb, 'staff certify with dated health facts');
select ok(pg_temp.row('juno') @> '{"statement_version":"shelter-pet-v1","needs_recertify":false}' and pg_temp.row('juno') ->> 'certified_at' is not null,
  'the list shows the certification');
select is((select changed from public.set_shelter_pet_adoptable(pg_temp.sp('juno'), true)), true, 'then the pet is adoptable');
select is(pg_temp.row('juno') ->> 'pet_status', 'adoptable', 'and listed so');
select is((select needs_recertify from public.save_shelter_pet_report_card(pg_temp.sp('juno'),
  '{"energy_level":"high","weight":"42.5","weight_unit":"lb","altered_status":"spayed"}')), true, 'changing certified facts asks for a new certification');
select is((select changed::text || '/' || needs_recertify from public.update_shelter_pet(pg_temp.sp('juno'), '{"pet_name":"Juno B","sex":null}')), 'true/true', 'pet facts are edited');
select is(pg_temp.row('juno') ->> 'needs_recertify', 'true', 'the list says so too');
select is((select count(*)::integer from public.public_sheltercard((select code from t_pet where k = 'juno')) c, jsonb_object_keys(to_jsonb(c)) x
           where x ~ 'health|certified_by|report'), 0, 'the public card carries no health facts');
set constraints all immediate;
reset role;
select is((select name || '/' || weight_minor || weight_unit || '/' || altered_status || '/' || coalesce(sex, '-') from public.pets
           where id = (select pet_id from t_pet where k = 'juno')), 'Juno B/425lb/spayed/-', 'edits reach the pet profile');
select throws_ok($$update private.shelter_pet_certifications set statement_version = statement_version, certified_at = now()$$, 'P0001', null,
  'certifications are append-only');

-- 4. Name, code, email; codes are not emails ------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok(format('select public.name_shelter_pet_guardian(%L, pg_temp.guardian() || %L)', pg_temp.sp('juno'), '{"pet_name":"X"}'), '22023', null,
  'naming a Guardian does not change the pet');
select is(pg_temp.name('juno'), 'staged/true', 'the shelter names the Guardian');
select is(pg_temp.name('juno'), 'staged/false', 'the same Guardian again changes nothing');
select throws_ok(format('select public.name_shelter_pet_guardian(%L, pg_temp.guardian(%L))', pg_temp.sp('juno'), 'second@example.invalid'), '23514', null,
  'one Guardian at a time');
select ok(pg_temp.row('juno') @> '{"pet_status":"waiting_for_guardian","invite_status":"not_sent","can_send":true,"can_name_guardian":false}', 'waiting, not sent');
select is((select status from public.issue_adoption_signup_code(pg_temp.act('juno'))), 'invited', 'a sign-up code is issued');
select ok(pg_temp.row('juno') @> '{"invite_status":"code_issued","invited_at":null,"can_send":true}'
  and pg_temp.row('juno') ->> 'signup_code' is not null, 'a code is not an email: nothing was sent, and sending is still open');
select is((select can_send and invited_at is null from public.list_adoption_activations('5a100000-0000-4000-8000-000000000001') where activation_id = pg_temp.act('juno')),
  true, 'the CL-07 list agrees');
reset role;
update private.adoption_activations set expires_at = now() + interval '1 day' where id = pg_temp.act('juno');
update private.secure_tokens set expires_at = now() + interval '1 day' where target_id = pg_temp.act('juno');
set local role authenticated;
select pg_temp.as_user('04');
select is((select delivery_kind || '/' || changed from public.send_adoption_activation(pg_temp.act('juno'))), 'invitation/true', 'the invitation is then emailed');
select is(pg_temp.row('juno') ->> 'invite_status', 'sending', 'sending');
set local role service_role;
select is(pg_temp.claim('juno'), 1, 'the mailer claims it');
select is(pg_temp.done('juno', true), 'sent', 'and sends it');
set local role authenticated;
select pg_temp.as_user('04');
select ok(pg_temp.row('juno') @> '{"invite_status":"sent","can_send":false,"can_remind":true}' and pg_temp.row('juno') ->> 'invited_at' is not null
  and pg_temp.row('juno') ->> 'signup_code' is not null, 'sent, with the code still valid');
reset role;
select ok((select bool_and(t.expires_at > now() + interval '29 days') from private.secure_tokens t
           where t.target_id = pg_temp.act('juno') and t.revoked_at is null), 'the invitation runs 30 days from delivery, and the code with it');

-- 5. Correct the email: the old link and code die --------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('03');
select throws_ok(format('select public.correct_adoption_adopter(%L, %L)', pg_temp.act('juno'), 'x@example.invalid'), '42501', null, 'another shelter cannot correct it');
select pg_temp.as_user('04');
select throws_ok(format('select public.correct_adoption_adopter(%L, %L)', pg_temp.act('juno'), 'nope'), '22023', null, 'the new email must be valid');
select is((select status || '/' || changed from public.correct_adoption_adopter(pg_temp.act('juno'), 'adopter-s1@example.invalid', 'Pat B. Adopter')), 'invited/true',
  'correcting only the name keeps the link');
select is((select status || '/' || changed from public.correct_adoption_adopter(pg_temp.act('juno'), 'Right@Example.invalid')), 'staged/true', 'the email is corrected');
select ok(pg_temp.row('juno') @> '{"invite_status":"not_sent","adopter_email":"right@example.invalid","adopter_name":"Pat B. Adopter","signup_code":null,"invited_at":null}',
  'and the invitation is not sent again');
select pg_temp.as_user('02');
select is((select result from public.accept_adoption_activation(pg_temp.tok('juno'))), 'unavailable', 'the link sent to the wrong address is dead');
select pg_temp.as_user('04');
select public.send_adoption_activation(pg_temp.act('juno'));
set local role service_role;
select is(pg_temp.claim('juno'), 1, 'a new invitation goes out');
select is((select email from t_tok where k = 'juno'), 'right@example.invalid', 'to the corrected address');
set local role authenticated;
select pg_temp.as_user('04');
select is((select status from public.correct_adoption_adopter(pg_temp.act('juno'), 'guardian-b@example.invalid')), 'staged', 'corrected while the mailer holds it');
set local role service_role;
select is(pg_temp.done('juno', true), 'stale_lease', 'the mailer''s late report changes nothing');
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.row('juno') ->> 'invite_status', 'not_sent', 'still not sent');
reset role;
update private.adoption_activations set email_corrections = 5 where id = pg_temp.act('juno');
select ok((select count(*) = 0 from private.audit_events e where e.target_id = pg_temp.act('juno') and e.context::text ~ '@'), 'the audit trail holds no email address');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok(format('select public.correct_adoption_adopter(%L, %L)', pg_temp.act('juno'), 'sixth@example.invalid'), '23514', null, 'corrections are limited');

-- 6. Accept: the same pet and the same card move ---------------------------------------------------------------
select public.send_adoption_activation(pg_temp.act('juno'));
set local role service_role;
select is(pg_temp.claim('juno'), 1, 'the invitation is claimed');
select is(pg_temp.done('juno', true), 'sent', 'and sent');
set local role authenticated;
select pg_temp.as_user('02');
select is((select result || '/' || (pet_id = (select pet_id from t_pet where k = 'juno')) from public.accept_adoption_activation(pg_temp.tok('juno'))),
  'accepted/true', 'accepting returns the shelter''s own pet');
set constraints all immediate;
select is((select name from public.pets where id = (select pet_id from t_pet where k = 'juno')), 'Juno B', 'the Guardian now reads the pet');
select results_eq($$select certificate_code, shelter_organization_id, status from public.pawsport_certificates where pet_id = (select pet_id from t_pet where k = 'juno')$$,
  $$select code, '5a100000-0000-4000-8000-000000000001'::uuid, 'active'::text from t_pet where k = 'juno'$$, 'one card: same code, same shelter');
select is(public.pawsport_view((select pet_id from t_pet where k = 'juno')) #>> '{certification,code}', (select code from t_pet where k = 'juno'), 'it is the Guardian''s card');
select is((select status from public.public_sheltercard((select code from t_pet where k = 'juno'))), 'certified', 'and still stands');
select pg_temp.as_user('01');
update public.pets set name = 'Hijack' where id = (select pet_id from t_pet where k = 'juno');
select pg_temp.as_user('02');
update public.pets set name = 'Private Name' where id = (select pet_id from t_pet where k = 'juno');
select pg_temp.as_user('04');
select ok(pg_temp.row('juno') @> '{"pet_status":"adopted","invite_status":"accepted","pet_name":"Juno B","adopter_name":null,"adopter_email":null,"can_edit":false,"can_name_guardian":false,"can_withdraw_pet":false}',
  'the shelter keeps its own record and sees no Guardian data');
select is((select adopter_name is null and adopter_email is null from public.list_adoption_activations('5a100000-0000-4000-8000-000000000001') where activation_id = pg_temp.act('juno')), true, 'nor in the CL-07 list');
select is((select adopter_name is null and adopter_email is null from public.list_adopted_out_pets('5a100000-0000-4000-8000-000000000001') where activation_id = pg_temp.act('juno')), true, 'nor in the adopted-out list');
select is((select count(*)::integer from public.pets where id = (select pet_id from t_pet where k = 'juno')), 0, 'staff cannot read the pet');
select throws_ok(format('select public.update_shelter_pet(%L, %L)', pg_temp.sp('juno'), '{"pet_name":"Back"}'), '23514', null, 'staff can no longer edit it');
select throws_ok(format('select public.certify_shelter_pet(%L, %L)', pg_temp.sp('juno'), 'shelter-pet-v1'), '23514', null, 'or certify it');
reset role;
select is((select created_by::text || '/' || adopted_self_reported from public.pets where id = (select pet_id from t_pet where k = 'juno')),
  '10000000-0000-0000-0000-000000000002/true', 'the pet record names the Guardian, not the staff member');
select is((select reason from private.if05_certification((select pet_id from t_pet where k = 'juno'), '10000000-0000-0000-0000-000000000002', 'pets', false)),
  'certified', 'IF-05 certifies it with no new rule');
update public.pet_adoption_records set record_status = 'revoked', revoked_at = now() where pet_id = (select pet_id from t_pet where k = 'juno');
select is((select status from public.public_sheltercard((select code from t_pet where k = 'juno'))), 'withdrawn', 'after adoption the adoption record governs the card');

-- 7. By code; decline; expiry ------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select ok(pg_temp.add('olive', '{"pet_name":"Olive","species":"cat"}') and pg_temp.name('olive') = 'staged/true', 'a second pet');
insert into t_tok(k, token) select 'olive', signup_code from public.issue_adoption_signup_code(pg_temp.act('olive'));
select pg_temp.as_user('01');
select is((select result || '/' || (pet_id = (select pet_id from t_pet where k = 'olive')) from public.accept_adoption_signup_code(pg_temp.tok('olive'))),
  'accepted/true', 'the counter code moves the same pet too');
select pg_temp.as_user('04');
select ok(pg_temp.add('kiwi', '{"pet_name":"Kiwi","species":"cat"}') and pg_temp.name('kiwi') = 'staged/true', 'a third pet');
insert into t_tok(k, token) select 'kiwi', private_token from (select 'adoption-signup-code:v1:' || signup_code as private_token from public.issue_adoption_signup_code(pg_temp.act('kiwi'))) x;
select pg_temp.as_user('01');
select is((select result from public.decline_adoption_activation(pg_temp.tok('kiwi'))), 'declined', '"not my pet"');
select pg_temp.as_user('04');
select ok(pg_temp.row('kiwi') @> '{"pet_status":"draft","invite_status":"declined","can_name_guardian":true}', 'the pet is still the shelter''s');
select is(pg_temp.name('kiwi'), 'staged/true', 'and another Guardian can be named');
select public.issue_adoption_signup_code(pg_temp.act('kiwi'));
reset role;
update private.adoption_activations set expires_at = now() - interval '1 minute' where id = pg_temp.act('kiwi');
set local role authenticated;
select pg_temp.as_user('04');
select ok(pg_temp.row('kiwi') @> '{"pet_status":"draft","invite_status":"expired","signup_code":null}', 'an expired invitation frees the pet');
select is(pg_temp.name('kiwi'), 'staged/true', 'for a new one');

-- 8. A pet the adopter already had -----------------------------------------------------------------------------------
select ok(pg_temp.add('chip', '{"pet_name":"Chip S","species":"dog","microchip_number":"985112000000901"}') and pg_temp.name('chip') = 'staged/true', 'a pet whose microchip is already known');
insert into t_tok(k, token) select 'chip', signup_code from public.issue_adoption_signup_code(pg_temp.act('chip'));
select ok(pg_temp.add('chip2', '{"pet_name":"Chip T","species":"dog","microchip_number":"985112000000901"}') and pg_temp.name('chip2') = 'staged/true', 'and another');
insert into t_tok(k, token) select 'chip2', signup_code from public.issue_adoption_signup_code(pg_temp.act('chip2'));
select pg_temp.as_user('02');
select is((select result || '/' || conflict_reason from public.accept_adoption_signup_code(pg_temp.tok('chip2'))), 'conflict/other_guardian', 'someone else''s pet goes to review');
select pg_temp.as_user('04');
select ok(pg_temp.row('chip2') @> '{"pet_status":"waiting_for_guardian","invite_status":"needs_review"}', 'shown as needs review');
select pg_temp.as_user('01');
select is((select result || '/' || pet_id from public.accept_adoption_signup_code(pg_temp.tok('chip'), '5a110000-0000-4000-8000-000000000001')),
  'accepted/5a110000-0000-4000-8000-000000000001', 'the Guardian links the pet they have');
set constraints all immediate;
select is((select certificate_code from public.pawsport_certificates where pet_id = '5a110000-0000-4000-8000-000000000001' and status = 'active'),
  (select code from t_pet where k = 'chip'), 'and the shelter''s card moves to it');
reset role;
select is((select record_status from public.pets where id = (select pet_id from t_pet where k = 'chip')), 'withdrawn', 'the shelter''s duplicate retires');

-- 9. Withdraw ------------------------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok(format('select public.withdraw_shelter_pet(%L, %L)', pg_temp.sp('kiwi'), ' '), '22023', null, 'a reason is required');
select is((select pet_status from public.withdraw_shelter_pet(pg_temp.sp('kiwi'), 'Entered twice')), 'withdrawn', 'the shelter withdraws a pet');
select ok(pg_temp.row('kiwi') @> '{"pet_status":"withdrawn","invite_status":"withdrawn","certificate_stands":false,"can_edit":false}', 'its invitation and card go with it');
select is((select status from public.public_sheltercard((select code from t_pet where k = 'kiwi'))), 'withdrawn', 'the public card says withdrawn');

-- 10. A revoked card is not replaced by adopting --------------------------------------------------------------------------
select ok(pg_temp.add('rev', '{"pet_name":"Rev","species":"dog"}') and pg_temp.name('rev') = 'staged/true', 'a pet');
select is((select r.status from public.revoke_pawsport_certificate((select c.id from public.pawsport_certificates c where c.certificate_code = (select code from t_pet where k = 'rev')), 'Mistake') r),
  'revoked', 'whose card the shelter revokes');
insert into t_tok(k, token) select 'rev', signup_code from public.issue_adoption_signup_code(pg_temp.act('rev'));
select pg_temp.as_user('02');
select is((select result from public.accept_adoption_signup_code(pg_temp.tok('rev'))), 'accepted', 'is adopted');
select is((select string_agg(status, ',') from public.pawsport_certificates where pet_id = (select pet_id from t_pet where k = 'rev')), 'revoked', 'and gets no second card');

-- 11. The one-step form enters the pet too -----------------------------------------------------------------------------------
select pg_temp.as_user('04');
insert into t_act select 'form', activation_id from public.record_adoption_activation('5a100000-0000-4000-8000-000000000001',
  pg_temp.guardian() || '{"source_adoption_id":"FORM-1","source_animal_id":"S1-F","pet_name":"Form","species":"dog"}');
insert into t_pet(k, id, code) select 'form', shelter_pet_id, certificate_code from public.list_shelter_pets('5a100000-0000-4000-8000-000000000001') where pet_name = 'Form';
select is((select status from public.public_sheltercard((select code from t_pet where k = 'form'))), 'certified', 'recording an adoption gives the pet its card at once');
select public.set_adoption_report_card(pg_temp.act('form'), '{"energy_level":"low"}');
select is(pg_temp.row('form') #>> '{report_card,energy_level}', 'low', 'with one report card');
select is((select status from public.withdraw_adoption_activation(pg_temp.act('form'), 'Fell through')), 'withdrawn', 'if the adoption falls through');
select is((select status from public.record_adoption_activation('5a100000-0000-4000-8000-000000000001',
  pg_temp.guardian() || '{"source_adoption_id":"FORM-2","source_animal_id":"S1-F","pet_name":"Form","species":"dog"}')), 'staged', 'the next one uses the same pet');
select is((select count(*)::integer from public.list_shelter_pets('5a100000-0000-4000-8000-000000000001', p_search => 'S1-F')), 1, 'not a second entry');
select is((select status from public.record_adoption_activation('5a100000-0000-4000-8000-000000000001',
  pg_temp.guardian() || '{"source_adoption_id":"FORM-3","source_animal_id":"S1-F","pet_name":"Form","species":"dog"}')), 'conflict', 'a second open adoption of one animal is a conflict');

-- 12. Lists --------------------------------------------------------------------------------------------------------------------
select pg_temp.as_user('03');
select is((select changed from public.add_shelter_pet('5a100000-0000-4000-8000-000000000002', '{"pet_name":"Elsewhere","species":"dog","source_animal_id":"S1-1"}')), true, 'another shelter may use the same animal id');
select throws_ok($$select * from public.list_shelter_pets()$$, '42501', null, 'only administrators list every shelter');
select throws_ok($$select * from public.list_adoption_activations(null)$$, '42501', null, 'or every adoption');
select pg_temp.as_user('05');
select is((select count(distinct shelter_organization_id)::integer from public.list_shelter_pets(p_limit => 200)
           where shelter_organization_id in ('5a100000-0000-4000-8000-000000000001', '5a100000-0000-4000-8000-000000000002')), 2, 'the founder sees every shelter''s pets');
select is((select adopter_name from public.list_shelter_pets(p_search => 'juno b')), 'Pat B. Adopter', 'and who adopted');
select is((select bool_or(can_edit or can_send or can_name_guardian or can_withdraw_pet or can_correct_email) from public.list_shelter_pets(p_limit => 200)), false, 'with no staff commands');
select ok((select count(distinct status) > 1 from public.list_adoption_activations(null)), 'and every adoption, not only conflicts');
select is((select bool_and(status = 'conflict') from public.list_adoption_activations(null, 'conflict')), true, 'or the review queue');
select is((select bool_and(pet_status = 'adopted') from public.list_shelter_pets(p_pet_status => 'adopted')), true, 'filtered by pet status');
select is((select bool_and(invite_status = 'needs_review') from public.list_shelter_pets(p_invite_status => 'needs_review')), true, 'or invite status');
select ok((select count(*) = 1 and min(total_count) > 1 from public.list_shelter_pets(p_limit => 1, p_offset => 1)), 'and paged, with the total');
select throws_ok($$select * from public.list_shelter_pets(p_pet_status => 'lost')$$, '22023', null, 'unknown filters are refused');

-- 13. Retention ------------------------------------------------------------------------------------------------------------------
reset role;
update private.adoption_activations set accepted_at = now() - interval '91 days' where id = pg_temp.act('juno');
set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select public.purge_adoption_activations();
reset role;
select is((select microchip_number from private.shelter_pets where id = pg_temp.sp('juno')), null, 'the shelter''s copy of the microchip goes with the contact data');

select * from finish();
rollback;

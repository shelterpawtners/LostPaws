-- CL-07b (#598, W-052): adopted-out list, in-person sign-up code, report card.
-- Synthetic, non-demo data only; everything is rolled back. Writes made as a
-- signed-in caller are followed by `set constraints all immediate`.
-- Personas (seed): A 10..01, B 10..02, partner 10..03, shelter admin 10..04,
-- platform admin 10..05, business owner 10..06, second shelter member 10..07.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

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
  ('c7b00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'CL07b Humane Society', 'active', false),
  ('c7b00000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'CL07b Other Rescue', 'active', false);
-- OT-1: acting as a shelter needs a platform-verified shelter.
update public.organizations set verified_at = now() where id in ('c7b00000-0000-4000-8000-000000000001', 'c7b00000-0000-4000-8000-000000000002');
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('c7b00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('c7b00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('c7b00000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active');

create temp table t_ids(k text primary key, v uuid);
create temp table t_txt(k text primary key, v text);
grant all on t_ids, t_txt to authenticated, anon, service_role;

create function pg_temp.id(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
create function pg_temp.txt(p_k text) returns text language sql as $$ select v from t_txt where k = p_k $$;
create function pg_temp.payload(p_adoption text, p_chip text default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('source_adoption_id', p_adoption, 'source_animal_id', 'AN-' || p_adoption,
    'adopter_email', 'adopter-cl07b@example.invalid', 'adopter_name', 'Pat Adopter', 'pet_name', 'Pepper',
    'species', 'Dog', 'breed', 'Terrier mix', 'sex', 'female', 'approximate_birth_date', '2023-05-01',
    'microchip_number', p_chip, 'adoption_date', to_char(current_date - 1, 'YYYY-MM-DD'),
    'consent_basis', 'adopter_requested')) $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 1. Privileges ----------------------------------------------------------------------------------------
reset role;
select ok(not has_function_privilege('anon', 'public.issue_adoption_signup_code(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.list_adopted_out_pets(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.set_adoption_report_card(uuid,jsonb)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.preview_adoption_signup_code(text)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.accept_adoption_signup_code(text,uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.pet_shelter_report_card(uuid)', 'EXECUTE'),
  'anonymous callers cannot use any adopted-out command');
select ok(not has_function_privilege('authenticated', 'private.cl07b_new_code()', 'EXECUTE')
      and not has_function_privilege('authenticated', 'private.cl07b_parse_report_card(jsonb)', 'EXECUTE'),
  'the private helpers are not callable by clients');
select ok(private.cl07b_new_code() ~ '^[0-9A-HJKMNP-TV-Z]{10}$', 'a new code is 10 Crockford base32 characters');
select is(private.cl07b_normalize_code(' abcde-fgho1 '), 'ABCDEFGH01', 'normalizing upper-cases, strips dashes and maps O to 0');
select is(private.cl07b_normalize_code('abcde-fghil'), 'ABCDEFGH11', 'I and L read as 1');
select is(private.cl07b_normalize_code('short'), null, 'too short is not a code');

-- 2. Record and report card ----------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
insert into t_ids select 'a1', activation_id from public.record_adoption_activation('c7b00000-0000-4000-8000-000000000001',
  pg_temp.payload('RO-1', '985112000000771'));
set constraints all immediate;

select pg_temp.as_user('03');
select throws_ok(format('select public.set_adoption_report_card(%L, %L)', pg_temp.id('a1'), '{"personality":"Sweet"}'),
  '42501', null, 'another shelter cannot write this shelter''s report card');

select pg_temp.as_user('07');
select throws_ok(format('select public.set_adoption_report_card(%L, %L)', pg_temp.id('a1'), '{"vaccines":"rabies"}'),
  '22023', null, 'clinical or any unlisted report card field is refused');
select throws_ok(format('select public.set_adoption_report_card(%L, %L)', pg_temp.id('a1'), '{"weight":"42"}'),
  '22023', null, 'a weight without a unit is refused');
select throws_ok(format('select public.set_adoption_report_card(%L, %L)', pg_temp.id('a1'), '{"good_with_cats":"maybe"}'),
  '22023', null, 'compatibility uses yes, no or not_tested');
select is((select changed from public.set_adoption_report_card(pg_temp.id('a1'),
  '{"color_markings":"Brindle, white chest","weight":"42.5","weight_unit":"lb","altered_status":"spayed",
    "good_with_dogs":"yes","good_with_cats":"no","good_with_kids":"not_tested","energy_level":"high",
    "personality":"Loves fetch","care_notes":"Two meals a day"}'::jsonb)), true,
  'a second member of the shelter records the report card');
set constraints all immediate;
select is((select changed from public.set_adoption_report_card(pg_temp.id('a1'),
  '{"color_markings":"Brindle, white chest","weight":"42.5","weight_unit":"lb","altered_status":"spayed",
    "good_with_dogs":"yes","good_with_cats":"no","good_with_kids":"not_tested","energy_level":"high",
    "personality":"Loves fetch","care_notes":"Two meals a day"}'::jsonb)), false,
  'the same report card again changes nothing');

-- 3. Issue the code and list -------------------------------------------------------------------------------
select pg_temp.as_user('03');
select throws_ok(format('select public.issue_adoption_signup_code(%L)', pg_temp.id('a1')),
  '42501', null, 'another shelter cannot issue a code');
select throws_ok($$select * from public.list_adopted_out_pets('c7b00000-0000-4000-8000-000000000001')$$,
  '42501', null, 'another shelter cannot see the adopted-out list');
select pg_temp.as_user('01');
select throws_ok($$select * from public.list_adopted_out_pets('c7b00000-0000-4000-8000-000000000001')$$,
  '42501', null, 'a Guardian cannot see the adopted-out list');

select pg_temp.as_user('04');
insert into t_txt select 'c1', signup_code from public.issue_adoption_signup_code(pg_temp.id('a1'));
set constraints all immediate;
select ok(pg_temp.txt('c1') ~ '^[0-9A-HJKMNP-TV-Z]{10}$', 'the shelter gets a one-time code');
select is((select status || '/' || signup_code || '/' || microchip_number || '/' || (report_card ->> 'personality')
           from public.list_adopted_out_pets('c7b00000-0000-4000-8000-000000000001') where activation_id = pg_temp.id('a1')),
  'invited/' || pg_temp.txt('c1') || '/985112000000771/Loves fetch',
  'the adopted-out list shows status, code, microchip and report card');
reset role;
select is((select count(*)::integer from private.secure_tokens t
           where t.target_id = pg_temp.id('a1') and t.token_digest = pg_temp.txt('c1')), 0,
  'the token stores a digest, not the code');
set local role authenticated;

-- Re-issue revokes the first code.
insert into t_txt select 'c2', signup_code from public.issue_adoption_signup_code(pg_temp.id('a1'));
set constraints all immediate;
select isnt(pg_temp.txt('c2'), pg_temp.txt('c1'), 're-issuing gives a new code');

select pg_temp.as_user('01');
select is((select availability from public.preview_adoption_signup_code(pg_temp.txt('c1'))), 'closed',
  'the replaced code no longer opens');
select is((select availability || '/' || pet_name || '/' || (report_card ->> 'energy_level')
           from public.preview_adoption_signup_code(lower(left(pg_temp.txt('c2'), 5) || '-' || right(pg_temp.txt('c2'), 5)))),
  'open/Pepper/high', 'the adopter previews the current code as typed, with the report card');
select is((select count(*)::integer from public.preview_adoption_signup_code('ZZZZZZZZZZ')), 0,
  'an unknown code shows nothing');

-- 4. Accept ---------------------------------------------------------------------------------------------------
insert into t_ids select 'pet1', pet_id from public.accept_adoption_signup_code(pg_temp.txt('c2'));
set constraints all immediate;
select isnt(pg_temp.id('pet1'), null, 'the adopter accepts with the code and gets the pet');
reset role;
select is((select p.name || '/' || p.altered_status || '/' || p.weight_minor || '/' || p.weight_unit
           from public.pets p where p.id = pg_temp.id('pet1')), 'Pepper/spayed/425/lb',
  'the pet gets its name, spay status and weight from the shelter');
select is((select first_verification_path from public.pet_adoption_records r
           where r.pet_id = pg_temp.id('pet1') and r.record_status = 'verified'), 'shelter_record',
  'the adoption is verified as a shelter record');
select is((select identifier_value from public.pet_identifiers i
           where i.pet_id = pg_temp.id('pet1') and i.identifier_type = 'microchip'), '985112000000771',
  'the microchip is carried to the pet');
set local role authenticated;
select is((select shelter_name || '/' || (report_card ->> 'color_markings')
           from public.pet_shelter_report_card(pg_temp.id('pet1'))), 'CL07b Humane Society/Brindle, white chest',
  'the Guardian sees the shelter''s report card');

select pg_temp.as_user('02');
select is((select count(*)::integer from public.pet_shelter_report_card(pg_temp.id('pet1'))), 0,
  'another Guardian sees no report card');
select is((select result from public.accept_adoption_signup_code(pg_temp.txt('c2'))), 'unavailable',
  'a used code cannot be used again');

select pg_temp.as_user('04');
select is((select status || '/' || coalesce(signup_code, 'none') || '/' || can_issue_code
           from public.list_adopted_out_pets('c7b00000-0000-4000-8000-000000000001') where activation_id = pg_temp.id('a1')),
  'accepted/none/false', 'after acceptance the list hides the code and offers no new one');
select throws_ok(format('select public.set_adoption_report_card(%L, %L)', pg_temp.id('a1'), '{"personality":"Changed"}'),
  '23514', null, 'the report card is fixed once the adopter accepts');

-- 5. Withdraw closes the code -------------------------------------------------------------------------------
insert into t_ids select 'a2', activation_id from public.record_adoption_activation('c7b00000-0000-4000-8000-000000000001',
  pg_temp.payload('RO-2'));
set constraints all immediate;
insert into t_txt select 'c3', signup_code from public.issue_adoption_signup_code(pg_temp.id('a2'));
select public.withdraw_adoption_activation(pg_temp.id('a2'), 'Returned to the shelter');
set constraints all immediate;
select pg_temp.as_user('02');
select is((select result from public.accept_adoption_signup_code(pg_temp.txt('c3'))), 'unavailable',
  'a withdrawn adoption''s code does not work');

-- 6. The recorder cannot accept their own code -------------------------------------------------------------------
select pg_temp.as_user('04');
insert into t_ids select 'a3', activation_id from public.record_adoption_activation('c7b00000-0000-4000-8000-000000000001',
  pg_temp.payload('RO-3'));
set constraints all immediate;
insert into t_txt select 'c4', signup_code from public.issue_adoption_signup_code(pg_temp.id('a3'));
set constraints all immediate;
select is((select result || '/' || conflict_reason from public.accept_adoption_signup_code(pg_temp.txt('c4'))),
  'conflict/recorder_is_invitee', 'the staff member who recorded the adoption cannot claim it');

select * from finish();
rollback;

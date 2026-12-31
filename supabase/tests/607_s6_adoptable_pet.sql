-- #607 packet S6: public_adoptable_pet. Synthetic, non-demo data only;
-- everything is rolled back. Personas (seed): A 10..01, shelter admin 10..04.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5a600000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S6 Humane Society', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5a600000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active');

create temp table t_pet(id uuid, pet_id uuid, code text);
grant all on t_pet to authenticated, anon;
create function pg_temp.sp() returns uuid language sql as $$ select id from t_pet $$;
create function pg_temp.code() returns text language sql as $$ select code from t_pet $$;
create function pg_temp.shown() returns integer language sql as $$
  select count(*)::integer from public.public_adoptable_pet(pg_temp.code()) $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.as_visitor(p_ip text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true),
         set_config('request.jwt.claim.role', 'anon', true),
         set_config('request.headers', json_build_object('x-forwarded-for', p_ip)::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Who may call it.
select ok(has_function_privilege('anon', 'public.public_adoptable_pet(text)', 'EXECUTE'), 'a visitor may call it');
select ok(has_function_privilege('authenticated', 'public.public_adoptable_pet(text)', 'EXECUTE'), 'so may a signed-in person');
select is((select count(*)::integer from pg_proc p, aclexplode(p.proacl) a
           where p.oid = 'public.public_adoptable_pet(text)'::regprocedure and a.grantee = 0), 0,
  'it is not granted to every role');

set local role authenticated;
select pg_temp.as_user('04');
insert into t_pet select r.shelter_pet_id, r.pet_id, r.certificate_code from public.add_shelter_pet(
  '5a600000-0000-4000-8000-000000000001',
  '{"pet_name":"Juno","species":"dog","breed":"Hound mix","sex":"female","approximate_birth_date":"2023-05-17","microchip_number":"985112000000966"}') r;
set constraints all immediate;

set local role anon;
select pg_temp.as_visitor('203.0.113.10');
select is(pg_temp.shown(), 0, 'nothing for a draft');

set local role authenticated;
select pg_temp.as_user('04');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1',
  '[{"fact":"rabies_vaccine","reported_on":"2026-12-01"}]')), 1, 'certified');
select is(pg_temp.shown(), 0, 'nothing for a certified pet that is not offered');
select is((select changed from public.set_shelter_pet_adoptable(pg_temp.sp(), true)), true, 'offered for adoption');

set local role anon;
select pg_temp.as_visitor('203.0.113.10');
select results_eq($$select * from public.public_adoptable_pet(pg_temp.code())$$,
  $$values ('S6 Humane Society'::text, 'Juno'::text, 'dog'::text, 'Hound mix'::text, 'female'::text, 2023, null::text)$$,
  'a visitor sees the certified facts, with the birth year only');
select is((select string_agg(k, ',' order by k) from public.public_adoptable_pet(pg_temp.code()) x, jsonb_object_keys(to_jsonb(x)) k),
  'birth_year,breed,pet_name,photo_path,sex,shelter_name,species', 'and no other field');
select is((select count(*)::integer from public.public_adoptable_pet((select pet_id::text from t_pet))), 1, 'the pet''s address works too');
select is((select count(*)::integer from public.public_adoptable_pet('SC-2222-2222')), 0, 'nothing for an unknown code');

-- Facts changed since certification.
set local role authenticated;
select pg_temp.as_user('04');
select is((select needs_recertify from public.update_shelter_pet(pg_temp.sp(), '{"pet_name":"Juno B"}')), true, 'edited');
select is(pg_temp.shown(), 0, 'nothing until the new facts are certified');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1')), 1, 'certified again');
select is((select pet_name from public.public_adoptable_pet(pg_temp.code())), 'Juno B', 'and shown again');

-- A named Guardian takes it off the list.
create temp table t_act as select activation_id as id, status from public.name_shelter_pet_guardian(pg_temp.sp(), jsonb_build_object(
  'adopter_name', 'Pat Adopter', 'adopter_email', 'adopter-s6@example.invalid',
  'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
select is((select status from t_act), 'staged', 'a Guardian is named');
select is(pg_temp.shown(), 0, 'nothing while waiting for the Guardian');
select is((select status from public.withdraw_adoption_activation((select id from t_act), 'Changed plans')), 'withdrawn', 'withdrawn');
select is(pg_temp.shown(), 1, 'back when the invitation ends');

-- A shelter no longer active shows nothing.
reset role;
update public.organizations set status = 'suspended' where id = '5a600000-0000-4000-8000-000000000001';
select is(pg_temp.shown(), 0, 'nothing for a suspended shelter');
update public.organizations set status = 'active' where id = '5a600000-0000-4000-8000-000000000001';

-- Attempt limits. One caller first: audit rows cannot be removed afterwards.
set local role anon;
select pg_temp.as_visitor('203.0.113.30');
select is((select sum((select count(*) from public.public_adoptable_pet('SC-2222-222' || g)))::integer from generate_series(2, 9) g), 0, 'wrong codes return nothing');
select is((select count(*)::integer from public.public_adoptable_pet('SC-3333-3332')), 0, 'and are counted');
select is((select count(*)::integer from public.public_adoptable_pet('SC-3333-3333')), 0, 'up to ten');
select throws_ok($$select * from public.public_adoptable_pet(pg_temp.code())$$, 'P0001', null, 'then that caller waits, even with a real code');
reset role;
insert into private.audit_events(action, target_type, outcome, context)
select 'pawsport.verify_rejected', 'pawsport_certificate', 'rejected', jsonb_build_object('caller', 'someone-else')
from generate_series(1, 1000);
set local role anon;
select pg_temp.as_visitor('203.0.113.20');
select is(pg_temp.shown(), 1, 'other people''s wrong codes never block a real card');
select throws_ok($$select * from public.public_adoptable_pet('SC-2222-2222')$$, 'P0001', null, 'the site-wide limit still stops unknown codes');

-- Withdrawn.
set local role authenticated;
select pg_temp.as_user('04');
select is((select pet_status from public.withdraw_shelter_pet(pg_temp.sp(), 'Moved')), 'withdrawn', 'withdrawn');
select is(pg_temp.shown(), 0, 'nothing for a withdrawn pet');

select * from finish();
rollback;

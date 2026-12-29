-- Guardian details and offer interests (#746). Synthetic data; rolled back.
--   Users (seed): 1 Guardian, 2 co-Guardian of the same pet, 5 platform administrator.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

set local role postgres;
insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data) values
  ('1f746000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'sh1-new@example.invalid', '{"full_name":"ignored","first_name":" Mary Ann ","last_name":"Smith","onboarding_type":"guardian"}'),
  ('1f746000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'sh1-old@example.invalid', '{"full_name":"Old Form Person","onboarding_type":"guardian"}'),
  ('1f746000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'sh1-long@example.invalid', jsonb_build_object('first_name', repeat('a', 300), 'last_name', 'B'));

select results_eq($$select first_name, last_name, full_name from public.profiles where id = '1f746000-0000-4000-8000-000000000001'$$,
  $$values ('Mary Ann'::text, 'Smith'::text, 'Mary Ann Smith'::text)$$, 'sign-up stores both names and fills full_name');
select results_eq($$select first_name, last_name, full_name from public.profiles where id = '1f746000-0000-4000-8000-000000000002'$$,
  $$values (null::text, null::text, 'Old Form Person'::text)$$, 'a sign-up with one name field is never split');
select is((select char_length(first_name) from public.profiles where id = '1f746000-0000-4000-8000-000000000003'), 80,
  'an overlong name is cut and does not fail the sign-up');
select is((select count(*)::integer from public.profiles where id::text like '10000000%' and (first_name is not null or last_name is not null)), 0,
  'existing profiles are not split by the migration');

-- The person edits their own name through the existing profile policy.
set local role authenticated;
select set_config('request.jwt.claim.sub', '1f746000-0000-4000-8000-000000000002', true);
update public.profiles set first_name = 'Olive', last_name = 'Person' where id = '1f746000-0000-4000-8000-000000000002';
select is((select full_name from public.profiles where id = '1f746000-0000-4000-8000-000000000002'), 'Olive Person',
  'saving the two names updates full_name');
update public.profiles set phone = '555-0100' where id = '1f746000-0000-4000-8000-000000000002';
select is((select first_name from public.profiles where id = '1f746000-0000-4000-8000-000000000002'), 'Olive',
  'other edits leave the names alone');
update public.profiles set full_name = 'Someone Else' where id = '1f746000-0000-4000-8000-000000000002';
select results_eq($$select first_name, last_name, full_name from public.profiles where id = '1f746000-0000-4000-8000-000000000002'$$,
  $$values (null::text, null::text, 'Someone Else'::text)$$, 'an older writer that sets only full_name clears the two names');
update public.profiles set first_name = 'Taken' where id = '1f746000-0000-4000-8000-000000000001';
set local role postgres;
select is((select first_name from public.profiles where id = '1f746000-0000-4000-8000-000000000001'), 'Mary Ann',
  'nobody can change another person''s name');

-- Private details and interests: own row, partial save, checked values.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select lives_ok($$select public.save_guardian_private_details(
  '{"street_address_1":"123 Example St","city":"Royal Oak","state_province":"mi","postal_code":" 48067 "}')$$, 'a Guardian saves their address');
select lives_ok($$select public.save_guardian_private_details('{"offer_interests":["restaurants","car_care","restaurants"]}')$$,
  'a Guardian saves offer interests on their own');
select results_eq($$select street_address_1, city, state_province, postal_code, offer_interests from public.guardian_private_details$$,
  $$values ('123 Example St'::text, 'Royal Oak'::text, 'MI'::text, '48067'::text, array['car_care','restaurants'])$$,
  'a partial save keeps the rest, and values are tidied');
select throws_ok($$select public.save_guardian_private_details('{"postal_code":"4806"}')$$, '22023', 'Enter a 5-digit ZIP code', 'a short ZIP is refused');
select throws_ok($$select public.save_guardian_private_details('{"state_province":"M1"}')$$, '22023', null, 'a bad state is refused');
select throws_ok($$select public.save_guardian_private_details('{"offer_interests":["grooming"]}')$$, '23514', null, 'an unknown interest is refused');
select throws_ok($$select public.save_guardian_private_details('{"offer_interests":[null]}')$$, '23514', null, 'an empty interest is refused');
select throws_ok($$select public.save_guardian_private_details('{"guardian_id":"x"}')$$, '22023', null, 'no one can name another Guardian');
select lives_ok($$select public.save_guardian_private_details('{"postal_code":null,"offer_interests":[]}')$$, 'a Guardian can clear both');
select results_eq($$select postal_code, cardinality(offer_interests), city from public.guardian_private_details$$,
  $$values (null::text, 0, 'Royal Oak'::text)$$, 'cleared values are gone and the city stays');
select throws_ok($$update public.guardian_private_details set postal_code = '48067'$$, '42501', null, 'no direct client write');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.guardian_private_details), 0, 'a co-Guardian reads nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::integer from public.guardian_private_details), 0, 'an administrator reads nothing');
set local role anon;
select throws_ok($$select 1 from public.guardian_private_details$$, '42501', null, 'signed-out visitors are refused');
select throws_ok($$select public.save_guardian_private_details('{"postal_code":"48067"}')$$, '42501', null, 'signed-out visitors cannot save');

-- Deleting the account removes the names, address and interests.
set local role authenticated;
select set_config('request.jwt.claim.sub', '1f746000-0000-4000-8000-000000000001', true);
select public.save_guardian_private_details('{"postal_code":"48067","offer_interests":["groceries"]}');
set local role postgres;
delete from auth.users where id = '1f746000-0000-4000-8000-000000000001';
select is((select count(*)::integer from public.profiles where id = '1f746000-0000-4000-8000-000000000001')
        + (select count(*)::integer from public.guardian_private_details where guardian_id = '1f746000-0000-4000-8000-000000000001'), 0,
  'deleting the account deletes the names, address and interests');

select * from finish();
rollback;

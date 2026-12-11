-- PawsPort P1c (#558): access rules for the new objects only (owner direction:
-- lean testing). Synthetic, non-demo data; everything is rolled back.
--   Users (seed): 1 primary, 2 co-Guardian, 7 former Guardian, 3 business.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Privileges
select ok(not has_table_privilege('authenticated', 'public.pet_allergies', 'insert')
          and not has_table_privilege('authenticated', 'public.pet_medications', 'update')
          and not has_table_privilege('authenticated', 'public.pet_conditions', 'delete'),
  'no client writes the health tables directly');
select ok(not has_table_privilege('authenticated', 'public.pawsport_numbers', 'select')
          and not has_table_privilege('authenticated', 'public.pawsport_numbers', 'update'),
  'no client reads or writes PawsPort numbers directly');
select ok(not has_function_privilege('anon', 'public.save_pet_health_item(uuid,text,jsonb)', 'execute'),
  'anonymous callers cannot add health details');

-- Fixture: a pet with a primary, a co-Guardian and a former Guardian.
set local role postgres;
insert into public.pets(id, created_by, name, species, is_demo) values
  ('3f1c0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'P1c Biscuit', 'dog', false),
  ('3f1c0000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'P1c Pepper', 'cat', false);
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, ended_at, end_reason) values
  ('3f1c0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '60 days', null, null),
  ('3f1c0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', now() - interval '30 days', null, null),
  ('3f1c0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'co_guardian', 'ended', now() - interval '50 days', now() - interval '40 days', 'left');
create temp table t_ids(k text primary key, v text);
grant all on t_ids to authenticated, anon;
insert into t_ids select 'num', pawsport_number from public.pawsport_numbers where pet_id = '3f1c0000-0000-4000-8000-000000000001';

-- PawsPort number
select matches((select pawsport_number from public.pawsport_numbers where pet_id = '3f1c0000-0000-4000-8000-000000000001'),
  '^SP[0-9]{7}$', 'a new pet gets a PawsPort number SP + 7 digits');
select isnt((select pawsport_number from public.pawsport_numbers where pet_id = '3f1c0000-0000-4000-8000-000000000001'),
  (select pawsport_number from public.pawsport_numbers where pet_id = '3f1c0000-0000-4000-8000-000000000002'),
  'each pet has its own number');
select throws_ok($$update public.pawsport_numbers set pawsport_number = 'SP0000001' where pet_id = '3f1c0000-0000-4000-8000-000000000001'$$,
  '42501', null, 'the number cannot be changed once issued');

-- Guardians add health details
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'allergy', item_id::text from public.save_pet_health_item('3f1c0000-0000-4000-8000-000000000001', 'allergy',
  '{"allergen":"Chicken","reaction":"Itchy skin","severity":"mild"}');
select is((select count(*)::integer from t_ids where k = 'allergy'), 1, 'the primary Guardian adds an allergy');
select throws_ok($$select public.save_pet_health_item('3f1c0000-0000-4000-8000-000000000001', 'allergy', '{"allergen":"Dust","vet":"x"}')$$,
  '22023', null, 'unknown fields are refused');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'med', item_id::text from public.save_pet_health_item('3f1c0000-0000-4000-8000-000000000001', 'medication',
  '{"name":"Apoquel","dose":"16 mg","frequency":"Once daily","route":"oral"}');
insert into t_ids select 'cond', item_id::text from public.save_pet_health_item('3f1c0000-0000-4000-8000-000000000001', 'condition',
  '{"name":"Seasonal allergies","status":"chronic"}');
select is((select count(*)::integer from t_ids where k in ('med', 'cond')), 2, 'a co-Guardian adds a medication and a condition');
select throws_ok($$select public.mark_pet_health_item_entered_in_error('allergy', (select v from t_ids where k = 'allergy')::uuid)$$,
  '42501', null, 'a co-Guardian cannot correct the primary Guardian''s item');

create temp table t_view as select public.pawsport_view('3f1c0000-0000-4000-8000-000000000001') as v;
select is((select v ->> 'pawsport_number' from t_view), (select v from t_ids where k = 'num'),
  'the view carries the PawsPort number');
select is((select jsonb_path_query_array(v, '$.health.allergies[*].allergen') from t_view), '["Chicken"]'::jsonb,
  'the view lists allergies');
select is((select v #>> '{health,medications,0,name}' from t_view), 'Apoquel', 'the view lists medications');
select is((select v #>> '{health,conditions,0,status}' from t_view), 'chronic', 'the view lists conditions with status');
select is((select v ->> 'edition' from t_view), 'standard', 'the P1 shape is unchanged (no adoption: Pet PawsPort)');

-- Primary corrects; the item leaves the view but stays on record.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select changed from public.mark_pet_health_item_entered_in_error('medication', (select v from t_ids where k = 'med')::uuid)), true,
  'the primary Guardian marks an item entered in error');
select is((select jsonb_array_length(public.pawsport_view('3f1c0000-0000-4000-8000-000000000001') #> '{health,medications}')), 0,
  'an item entered in error leaves the view');

-- Refused: former Guardian, business.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select throws_ok($$select public.save_pet_health_item('3f1c0000-0000-4000-8000-000000000001', 'allergy', '{"allergen":"Beef"}')$$,
  '42501', null, 'a former Guardian cannot add health details');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.pet_allergies) + (select count(*)::integer from public.pet_medications)
          + (select count(*)::integer from public.pet_conditions), 0, 'a business reads no health rows');

-- Verify attempt limit: 10 wrong codes per caller in 15 minutes.
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.5, 10.0.0.1"}', true);
select public.verify_pawsport_certificate('SC-2222-222' || g::text) from generate_series(1, 10) g;
select throws_ok($$select public.verify_pawsport_certificate('SC-2222-2222')$$, 'P0001',
  'Too many incorrect codes. Wait a few minutes and try again.', 'the 11th wrong code from one caller is refused');
select set_config('request.headers', '{"x-forwarded-for":"198.51.100.7"}', true);
select is((select certified from public.verify_pawsport_certificate('SC-2222-2222')), false,
  'another caller can still verify');

select * from finish();
rollback;

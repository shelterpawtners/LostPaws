-- #607: the shelter pet photo. Synthetic, non-demo data only; everything is
-- rolled back. Personas (seed): A 10..01, outsider 10..03, shelter staff
-- 10..04, another shelter's staff 10..06.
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
  ('5b700000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'Photo Humane Society', 'active', now(), false),
  ('5b700000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'shelter', 'shelter', 'Other Rescue', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5b700000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5b700000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
-- Storage refuses SQL deletes unless this is set; the policies still apply.
select set_config('storage.allow_delete_query', 'true', true);

create temp table t_pet(id uuid, pet_id uuid, code text);
grant all on t_pet to authenticated, anon;
create function pg_temp.sp() returns uuid language sql as $$ select id from t_pet $$;
create function pg_temp.code() returns text language sql as $$ select code from t_pet $$;
create function pg_temp.path(p_n text, p_org text default '1') returns text language sql as $$
  select '5b700000-0000-4000-8000-00000000000' || p_org || '/' || pg_temp.sp() || '/00000000-0000-4000-8000-00000000000' || p_n || '.jpg' $$;
create function pg_temp.upload(p_name text) returns void language sql as $$
  insert into storage.objects(bucket_id, name) values ('shelter-pet-photos', p_name) $$;
create function pg_temp.remove(p_name text) returns integer language plpgsql as $$
declare n integer;
begin
  delete from storage.objects where bucket_id = 'shelter-pet-photos' and name = p_name;
  get diagnostics n = row_count;
  return n;
end $$;
-- Files the caller can reach with one storage operation.
create function pg_temp.files(p_operation text) returns integer language plpgsql as $$
begin
  perform set_config('storage.operation', p_operation, true);
  return (select count(*) from storage.objects where bucket_id = 'shelter-pet-photos');
end $$;
create function pg_temp.opens() returns integer language sql as $$ select pg_temp.files('storage.object.get_authenticated') $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.as_visitor() returns void language sql as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true),
         set_config('request.headers', '{"x-forwarded-for":"203.0.113.40"}', true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select results_eq($$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'shelter-pet-photos'$$,
  $$values (false, 5242880::bigint, array['image/jpeg'])$$, 'the bucket is private, JPEG only, 5 MB');
select ok(not has_function_privilege('anon', 'public.set_shelter_pet_photo(uuid, text)', 'EXECUTE'), 'a visitor cannot set a photo');
select ok(not has_function_privilege('anon', 'public.list_shelter_pets(uuid, text, text, text, integer, integer)', 'EXECUTE'), 'or list pets');
select ok(not has_function_privilege('authenticated', 'private.adoptable_facts(uuid)', 'EXECUTE'), 'the shared rule is not callable');

set local role authenticated;
select pg_temp.as_user('04');
insert into t_pet select r.shelter_pet_id, r.pet_id, r.certificate_code from public.add_shelter_pet(
  '5b700000-0000-4000-8000-000000000001', '{"pet_name":"Juno","species":"dog"}') r;
set constraints all immediate;

-- Adding files.
select lives_ok($$select pg_temp.upload(pg_temp.path('1'))$$, 'staff upload for a pet in their care');
select throws_ok($$select pg_temp.upload(pg_temp.path('1', '2'))$$, '42501', null, 'not under another shelter''s folder');
select throws_ok($$select pg_temp.upload('5b700000-0000-4000-8000-000000000001/' || gen_random_uuid() || '/00000000-0000-4000-8000-000000000001.jpg')$$, '42501', null, 'not for a pet that does not exist');
select throws_ok($$select pg_temp.upload(replace(pg_temp.path('1'), '.jpg', '.png'))$$, '42501', null, 'not under another kind of name');
select throws_ok($$select pg_temp.upload('loose.jpg')$$, '42501', null, 'not outside a pet''s folder');
select pg_temp.as_user('06');
select throws_ok($$select pg_temp.upload(pg_temp.path('2'))$$, '42501', null, 'another shelter''s staff cannot upload');
select is(pg_temp.opens(), 0, 'or open the file');
select is(pg_temp.files('storage.object.list'), 0, 'or list it');
select is(pg_temp.remove(pg_temp.path('1')), 0, 'or remove it');
select throws_ok($$select * from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('1'))$$, '42501', null, 'or put it in use');
select pg_temp.as_user('03');
select throws_ok($$select pg_temp.upload(pg_temp.path('2'))$$, '42501', null, 'nor can someone with no shelter upload');
select is(pg_temp.opens(), 0, 'or open it');
set local role anon;
select pg_temp.as_visitor();
select throws_ok($$select pg_temp.upload(pg_temp.path('2'))$$, '42501', null, 'nor a visitor upload');
select is(pg_temp.opens(), 0, 'or open it');

-- Putting a photo in use.
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$select * from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('9'))$$, '22023', 'Upload the photo first', 'a file that was never uploaded is refused');
select throws_ok($$select * from public.set_shelter_pet_photo(pg_temp.sp(), '../x.jpg')$$, '22023', null, 'so is a loose path');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1')), 1, 'certified without a photo');
select results_eq($$select photo_path, previous_photo_path, changed, needs_recertify from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('1'))$$,
  $$select pg_temp.path('1'), null::text, true, true$$, 'a new photo asks for certification again');
select is((select changed from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('1'))), false, 'the same photo changes nothing');
select is((select photo_path from public.list_shelter_pets('5b700000-0000-4000-8000-000000000001')), pg_temp.path('1'), 'staff see it on their list');
select is(pg_temp.remove(pg_temp.path('1')), 0, 'the photo in use cannot be removed');
create temp table t_updated(n integer);
with u as (update storage.objects set name = pg_temp.path('8') where bucket_id = 'shelter-pet-photos' returning 1)
insert into t_updated select count(*) from u;
select is((select n from t_updated), 0, 'or renamed or overwritten');

-- What the public sees.
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'nothing public before it is certified and offered');
set local role authenticated;
select pg_temp.as_user('04');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1')), 1, 'certified with the photo');
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp(), true)), true, 'and offered');
select lives_ok($$select pg_temp.upload(pg_temp.path('2'))$$, 'a second file, not in use');
set local role anon;
select pg_temp.as_visitor();
select is((select photo_path from public.public_adoptable_pet(pg_temp.code())), pg_temp.path('1'), 'the page names the photo');
select is(pg_temp.opens(), 1, 'a visitor opens the photo in use, not the other file');
select is(pg_temp.files('storage.object.list'), 0, 'but cannot list the bucket');
select is(pg_temp.files('storage.object.sign'), 0, 'or make a signed link');
select is(pg_temp.files(''), 0, 'or read the table directly');
select is(pg_temp.remove(pg_temp.path('1')), 0, 'or remove it');
set local role authenticated;
select pg_temp.as_user('06');
select is(pg_temp.opens(), 1, 'another shelter''s staff see only what the public sees');
select is(pg_temp.files('storage.object.list'), 0, 'and list nothing');

-- A changed photo is not public until it is certified.
select pg_temp.as_user('04');
select is((select previous_photo_path from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('2'))), pg_temp.path('1'), 'the photo is changed');
select is(pg_temp.remove(pg_temp.path('1')), 1, 'the old file can now be removed');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'the new photo is not public yet');
set local role authenticated;
select pg_temp.as_user('04');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1')), 1, 'certified again');
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp(), true)), true, 'and offered');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 1, 'now it is');

-- Taken off the list, then a Guardian is named.
set local role authenticated;
select pg_temp.as_user('04');
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp(), false)), false, 'no longer offered');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'closed at once');
set local role authenticated;
select pg_temp.as_user('04');
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp(), true)), true, 'offered again');
create temp table t_act as select activation_id as id from public.name_shelter_pet_guardian(pg_temp.sp(), jsonb_build_object(
  'adopter_name', 'Pat Adopter', 'adopter_email', 'guardian.a@lostpaws.test',
  'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
grant select on t_act to anon;
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'closed while a Guardian is named');

-- Suspended shelter: nobody but an administrator.
reset role;
update public.organizations set status = 'suspended' where id = '5b700000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.opens(), 0, 'a suspended shelter''s staff open nothing');
reset role;
update public.organizations set status = 'active' where id = '5b700000-0000-4000-8000-000000000001';

-- Adopted: the shelter keeps the photo, no one else has it.
set local role authenticated;
select pg_temp.as_user('04');
create temp table t_code as select private_code.signup_code as code from public.issue_adoption_signup_code((select id from t_act)) private_code;
grant select on t_code to authenticated;
select pg_temp.as_user('01');
create temp table t_accepted as select r.result from public.accept_adoption_signup_code((select code from t_code)) r;
select is((select result from t_accepted), 'accepted', 'the Guardian accepts');
select is(pg_temp.opens(), 0, 'the Guardian does not receive the shelter''s photo');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'and it is closed to visitors');
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.opens(), 1, 'the shelter still opens it');
select throws_ok($$select pg_temp.upload(pg_temp.path('3'))$$, '42501', null, 'but adds no more');
select throws_ok($$select * from public.set_shelter_pet_photo(pg_temp.sp(), null)$$, '23514', null, 'and cannot change it');
select is(pg_temp.remove(pg_temp.path('2')), 0, 'or remove it from the frozen record');

-- Withdrawn.
delete from t_pet;
insert into t_pet select r.shelter_pet_id, r.pet_id, r.certificate_code from public.add_shelter_pet(
  '5b700000-0000-4000-8000-000000000001', '{"pet_name":"Milo","species":"cat"}') r;
select lives_ok($$select pg_temp.upload(pg_temp.path('4'))$$, 'a second pet''s photo');
select is((select changed from public.set_shelter_pet_photo(pg_temp.sp(), pg_temp.path('4'))), true, 'in use');
select is((select count(*)::integer from public.certify_shelter_pet(pg_temp.sp(), 'shelter-pet-v1')), 1, 'certified');
select is((select adoptable from public.set_shelter_pet_adoptable(pg_temp.sp(), true)), true, 'offered');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 1, 'public');
set local role authenticated;
select pg_temp.as_user('04');
select is((select pet_status from public.withdraw_shelter_pet(pg_temp.sp(), 'Moved')), 'withdrawn', 'withdrawn');
set local role anon;
select pg_temp.as_visitor();
select is(pg_temp.opens(), 0, 'closed to visitors');

-- A former staff member.
reset role;
update public.organization_memberships set status = 'revoked'
where organization_id = '5b700000-0000-4000-8000-000000000001' and user_id = '10000000-0000-0000-0000-000000000004';
set local role authenticated;
select pg_temp.as_user('04');
select is(pg_temp.opens(), 0, 'a former staff member opens nothing');

select * from finish();
rollback;

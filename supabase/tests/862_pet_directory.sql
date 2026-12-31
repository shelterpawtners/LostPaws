-- #862 packet 1: the pet directory. Synthetic data; rolled back.
-- Personas (seed): Guardian 10..01, Guardian 10..02, shelter owner 10..04, platform admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid, x text);
grant all on t to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.txt(p text) returns text language sql as $$ select x from t where k = p $$;
create function pg_temp.be(p text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p = '' then '' else '10000000-0000-0000-0000-0000000000' || p end, true),
         set_config('request.headers', '{"x-forwarded-for":"203.0.113.62"}', true) $$;
create function pg_temp.names() returns text language sql as $$
  select string_agg(pet_name, ',' order by pet_name) from public.public_pet_directory() where pet_name like 'Pd%' $$;
create function pg_temp.listed(p text) returns boolean language sql security definer as $$
  select exists (select 1 from private.pd_listed() where pet_id = pg_temp.id(p)) $$;
create function pg_temp.upload(p_name text) returns void language sql as $$
  insert into storage.objects(bucket_id, name) values ('pet-directory-photos', p_name) $$;
create function pg_temp.files(p_operation text) returns integer language plpgsql as $$
begin
  perform set_config('storage.operation', p_operation, true);
  return (select count(*) from storage.objects where bucket_id = 'pet-directory-photos');
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- What a listing may say.
select is(private.pd_first_name('Biscuit Smith'), 'Biscuit', 'first name only');
select is(private.pd_first_name('Mr. Whiskers Jones'), 'Mr. Whiskers', 'a title keeps the next word');
select is(private.pd_first_name('248-555-0100'), null, 'a phone number is not a name');
select is(private.pd_first_name('a@b.example'), null, 'nor is an email');
select is(private.pd_city('royal  oak'), 'Royal Oak', 'a city is tidied');
select is(private.pd_city('12 Main St'), null, 'a street is not a city');
select is(private.pd_city('48067'), null, 'nor is a ZIP');
select is(private.pd_type('Parrot'), 'other', 'other types share one label');

-- Access.
select is((select string_agg(p.proname, ',' order by p.proname) from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname ~ 'pet_directory|pet_listing'
             and has_function_privilege('anon', p.oid, 'execute')),
  'pet_directory_open,public_pet_directory,public_pet_directory_cities', 'a visitor may call only the public reads');
select is((select count(*)::integer from pg_proc p where p.pronamespace = 'public'::regnamespace
             and p.proname like 'service%pet_directory%' and has_function_privilege('authenticated', p.oid, 'execute')), 0,
  'members cannot call the server functions');
select is((select count(*)::integer from pg_class c where c.relnamespace = 'private'::regnamespace and c.relname like 'pet_directory%' and c.relkind = 'r'
             and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select') or not c.relrowsecurity)), 0,
  'no client reads the tables');
select results_eq($$select public, allowed_mime_types from storage.buckets where id = 'pet-directory-photos'$$,
  $$values (false, array['image/jpeg'])$$, 'the photo bucket is private');

-- A shelter with a public listing in Royal Oak, and pets of Guardian 01.
insert into t(k, v) select k, gen_random_uuid() from unnest(array['org', 'a', 'b', 'demo', 'dead', 'none']) k;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo)
values (pg_temp.id('org'), '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'PD Shelter', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status)
values (pg_temp.id('org'), '10000000-0000-0000-0000-000000000004', 'owner', 'active');
insert into public.organization_directory_listings(listing_status, display_name, organization_type_code, city, source_system_id, provenance_code, organization_id, created_by)
select 'claimed', 'PD Shelter', 'shelter', 'ROYAL OAK', (select id from public.source_systems limit 1),
       (select code from public.provenance_types limit 1), pg_temp.id('org'), '10000000-0000-0000-0000-000000000004';
insert into public.pets(id, created_by, name, species, breed, is_demo, life_status, primary_photo_path) values
  (pg_temp.id('a'), '10000000-0000-0000-0000-000000000001', 'Pda Private Surname', 'dog', 'Beagle', false, 'living', 'x/a/1.jpg'),
  (pg_temp.id('b'), '10000000-0000-0000-0000-000000000001', 'Pdb', 'cat', null, false, 'living', null),
  (pg_temp.id('demo'), '10000000-0000-0000-0000-000000000001', 'Pddemo', 'dog', null, true, 'living', null),
  (pg_temp.id('dead'), '10000000-0000-0000-0000-000000000001', 'Pddead', 'dog', null, false, 'deceased', null),
  (pg_temp.id('none'), '10000000-0000-0000-0000-000000000001', 'Pdnone', 'dog', null, false, 'living', null);
insert into public.guardianships(pet_id, guardian_id, relationship, status)
select v, '10000000-0000-0000-0000-000000000001', 'primary', 'active' from t where k in ('a', 'b', 'demo', 'dead');
select is((select count(*)::integer from private.pet_directory_settings where pet_id in (select v from t)), 5, 'every new pet gets settings');

-- Off.
set local role anon;
select pg_temp.be('');
select ok(not public.pet_directory_open(), 'closed at first');
select is((select count(*)::integer from public.public_pet_directory()), 0, 'nothing while closed');
select is((select count(*)::integer from public.public_pet_directory_cities()), 0, 'no cities either');
set local role authenticated;
select pg_temp.be('05');
select throws_ok($$select public.platform_set_pet_directory_open(true, 'try to open')$$, '23514', null, 'an administrator cannot make the first opening');
select pg_temp.be('01');
select ok(not public.pet_directory_notice_due(), 'no notice while closed');
select throws_ok($$select public.platform_set_pet_directory_open(false, 'not mine')$$, '42501', null, 'a member cannot use the switch');
reset role;
insert into private.pet_directory_switch(is_open, reason) values (true, 'test opening');
select throws_ok($$update private.pet_directory_switch set is_open = false$$, null, null, 'the switch history is not edited');

-- On.
set local role anon;
select pg_temp.be('');
select is(pg_temp.names(), 'Pda,Pdb', 'living, real pets with a Guardian');
select is((select string_agg(k, ',' order by k) from (select * from public.public_pet_directory() limit 1) x, jsonb_object_keys(to_jsonb(x)) k),
  'adopt_code,adoptable,city,listing_id,pet_name,pet_type,photo_bucket,photo_path,place,total_count', 'only the approved facts');
select is((select count(*)::integer from public.public_pet_directory() l join t on t.v = l.listing_id), 0, 'the pet id is never the listing id');
select is((select string_agg(pet_name, ',') from public.public_pet_directory('cat') where pet_name like 'Pd%'), 'Pdb', 'type filter');

-- City: the Guardian's entry.
set local role authenticated;
select pg_temp.be('01');
select lives_ok($$select public.save_pet_profile_details(pg_temp.id('a'), '{"city":"ferndale","postal_code":"48220"}')$$, 'the Guardian enters a city');
set local role anon;
select pg_temp.be('');
select results_eq($$select pet_name, city, place from public.public_pet_directory(null, 'Ferndale')$$, $$values ('Pda', 'Ferndale', 'home')$$, 'city filter');
select ok('Ferndale' in (select city from public.public_pet_directory_cities()), 'the city is offered as a filter');

-- Photo copies.
set local role authenticated;
select pg_temp.be('01');
insert into t(k, x) select 'photo', listing_id || '/' || gen_random_uuid() || '.jpg' from public.my_pet_directory_settings() where pet_id = pg_temp.id('a');
select lives_ok($$select pg_temp.upload(pg_temp.txt('photo'))$$, 'the Guardian uploads a copy');
select throws_ok($$select pg_temp.upload(gen_random_uuid() || '/' || gen_random_uuid() || '.jpg')$$, '42501', null, 'not under another listing');
select throws_ok($$select public.set_pet_directory_photo(pg_temp.id('a'), pg_temp.txt('photo'), 'x/a/old.jpg')$$, '40001', null, 'a copy of an older photo is refused');
select pg_temp.be('02');
select throws_ok($$select public.set_pet_directory_photo(pg_temp.id('a'), pg_temp.txt('photo'), 'x/a/1.jpg')$$, '42501', null, 'nobody else sets it');
select is(pg_temp.files('storage.object.list'), 0, 'another member cannot list files');
set local role anon;
select is(pg_temp.files('storage.object.get_authenticated'), 0, 'an unused copy is not public');
set local role authenticated;
select pg_temp.be('01');
select lives_ok($$select public.set_pet_directory_photo(pg_temp.id('a'), pg_temp.txt('photo'), 'x/a/1.jpg')$$, 'the copy is put in use');
set local role anon;
select pg_temp.be('');
select is((select photo_path from public.public_pet_directory() where pet_name = 'Pda'), pg_temp.txt('photo'), 'the listing shows it');
select is(pg_temp.files('storage.object.get_authenticated'), 1, 'a visitor can open it');
select is(pg_temp.files('storage.object.sign'), 0, 'but not make a link that lasts');
select is(pg_temp.files('storage.object.list'), 0, 'or list files');
reset role;
update public.pets set primary_photo_path = 'x/a/2.jpg' where id = pg_temp.id('a');
select is((select photo_path from private.pd_listed() where pet_id = pg_temp.id('a')), null, 'a new main photo hides the old copy');
select ok(pg_temp.id('a') in (select pet_id from public.service_pet_directory_photos_due()), 'and it is due for a new copy');
update public.pets set primary_photo_path = 'x/a/1.jpg' where id = pg_temp.id('a');

-- Hiding: any Guardian hides, only the primary shows.
insert into public.guardianships(pet_id, guardian_id, relationship, status)
values (pg_temp.id('a'), '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active');
set local role authenticated;
select pg_temp.be('02');
select is((select show_in_directory from public.save_pet_directory_settings(pg_temp.id('a'), '{"show_in_directory":false}')), false, 'a co-Guardian hides the pet');
select throws_ok($$select public.save_pet_directory_settings(pg_temp.id('a'), '{"show_in_directory":true}')$$, '42501', null, 'but cannot show it');
select throws_ok($$select public.save_pet_directory_settings(pg_temp.id('b'), '{"show_in_directory":false}')$$, '42501', null, 'nor touch another pet');
set local role anon;
select pg_temp.be('');
select is(pg_temp.names(), 'Pdb', 'hidden at once');
select is(pg_temp.files('storage.object.get_authenticated'), 0, 'with its photo');

-- A co-Guardian who becomes primary keeps the choice; a new home does not.
reset role;
insert into t(k, v) select 'listing', listing_id from private.pet_directory_settings where pet_id = pg_temp.id('a');
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred' where pet_id = pg_temp.id('a');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at)
values (pg_temp.id('a'), '10000000-0000-0000-0000-000000000002', 'primary', 'active', clock_timestamp());
select ok(not pg_temp.listed('a'), 'still hidden for a former co-Guardian');
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred' where pet_id = pg_temp.id('a') and ended_at is null;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at)
values (pg_temp.id('a'), '10000000-0000-0000-0000-000000000004', 'primary', 'active', clock_timestamp());
select ok(pg_temp.listed('a'), 'a new home starts fresh');
select results_eq($$select listing_id = pg_temp.id('listing'), photo_path from private.pet_directory_settings where pet_id = pg_temp.id('a')$$,
  $$values (false, null::text)$$, 'with a new listing and no photo');

-- An open move takes a pet off.
insert into private.pet_moves(pet_id, move_kind, move_status, started_side) values (pg_temp.id('b'), 'private_rehome', 'requested', 'guardian');
select ok(not pg_temp.listed('b'), 'not listed during a move');
update private.pet_moves set move_status = 'cancelled', decided_at = clock_timestamp() where pet_id = pg_temp.id('b');
select ok(pg_temp.listed('b'), 'listed again when it is cancelled');

-- Notice.
set local role authenticated;
select pg_temp.be('01');
select ok(public.pet_directory_notice_due(), 'the notice is due');
select lives_ok($$select public.mark_pet_directory_notice_seen()$$, 'seen');
select ok(not public.pet_directory_notice_due(), 'and not shown again');

-- Shelter pets.
select pg_temp.be('04');
with r as (select * from public.add_shelter_pet(pg_temp.id('org'), '{"pet_name":"Pdjuno","species":"dog"}'))
insert into t(k, v, x) select 'sp', shelter_pet_id, certificate_code from r union all select 'juno', pet_id, null from r;
set constraints all immediate;
select ok(not pg_temp.listed('juno'), 'a pet in care is not listed');
select lives_ok($$select public.certify_shelter_pet(pg_temp.id('sp'), 'shelter-pet-v1')$$, 'certified');
select lives_ok($$select public.set_shelter_pet_adoptable(pg_temp.id('sp'), true)$$, 'offered for adoption');
set local role anon;
select pg_temp.be('');
select results_eq($$select pet_name, city, place, adoptable, adopt_code = pg_temp.txt('sp') from public.public_pet_directory() where pet_name = 'Pdjuno'$$,
  $$values ('Pdjuno', 'Royal Oak', 'shelter', true, true)$$, 'listed as adoptable with a link to its page');
set local role authenticated;
select pg_temp.be('04');
insert into t(k, v) select 'act', activation_id from public.name_shelter_pet_guardian(pg_temp.id('sp'), jsonb_build_object(
  'adopter_name', 'Pat Adopter', 'adopter_email', 'adopter-pd@example.invalid',
  'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
set local role anon;
select pg_temp.be('');
select results_eq($$select place, adoptable, adopt_code, photo_path from public.public_pet_directory() where pet_name = 'Pdjuno'$$,
  $$values ('adopted', false, null::text, null::text)$$, 'still listed while the adopter has no account, without code or photo');
reset role;
update private.adoption_activations set status = 'conflict', conflict_reason = 'other_guardian' where id = pg_temp.id('act');
select ok(not pg_temp.listed('juno'), 'not while the adoption is in review');
update private.adoption_activations set status = 'staged', conflict_reason = null where id = pg_temp.id('act');
select ok(pg_temp.listed('juno'), 'listed again');
insert into private.adoption_email_optouts(email_digest) values (private.adoption_email_digest('adopter-pd@example.invalid'));
select ok(not pg_temp.listed('juno'), 'not after the adopter asks us to stop');

-- Administrators.
set local role authenticated;
select pg_temp.be('05');
select is(public.platform_set_pet_listing_hidden(pg_temp.id('b'), true, 'Unsuitable photo'), true, 'an administrator hides a listing');
select ok(not pg_temp.listed('b'), 'and it is gone');
select is(public.platform_set_pet_directory_open(false, 'Pause for a check'), false, 'closes the directory');
select is((select count(*)::integer from public.public_pet_directory()), 0, 'nothing is shown');
select is(public.platform_set_pet_directory_open(true, 'Checked'), true, 'and opens it again');

-- Copying in bulk is slowed.
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.headers', '{"x-forwarded-for":"203.0.113.63"}', true);
select is((select count(*)::integer from generate_series(1, 60) g where (select count(*) from public.public_pet_directory(null, null, 24, g * 1000)) = 0), 60, 'sixty pages in ten minutes');
select throws_ok($$select public.public_pet_directory()$$, 'P0001', null, 'then a wait');

select * from finish();
rollback;

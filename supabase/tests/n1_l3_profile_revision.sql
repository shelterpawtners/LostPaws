-- N1 L3 successor (#253): profile revision consistency for save_partner_profile.
-- Exercises the exact M3 client contract: the token is the profile row's
-- updated_at, null means "no profile yet", 40001 (or L3's exact 22023 message
-- for a null token) means stale. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3e000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'N1 Revision Biz', 'active', false),
  ('3e000000-0000-4000-8000-000000000012', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'N1 Other Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3e000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('3e000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000001', 'publisher', 'active'),
  ('3e000000-0000-4000-8000-000000000012', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_locations(organization_id, location_type, city, state_province, is_primary, created_by)
  values ('3e000000-0000-4000-8000-000000000011', 'physical', 'Ann Arbor', 'MI', true, '10000000-0000-0000-0000-000000000006');
create temporary table n1_cat on commit drop as
  select code, id from public.partner_categories where code in ('grooming','walking','boarding');
create temporary table n1_tok(name text primary key, ts timestamptz) on commit drop;
grant select on n1_cat to authenticated;
grant select, insert, update on n1_tok to authenticated;
-- R1 cutover (20261205170000) revoked direct client writes on the five profile
-- tables; save_partner_profile is now their only client writer. RLS and the server
-- guards below still protect every writer, so this rolled-back transaction grants
-- the legacy client privileges back to keep exercising them.
grant insert, update, delete on public.organization_partner_profiles, public.organization_private_contacts,
  public.organization_categories, public.organization_social_links, public.organization_business_hours
  to anon, authenticated;
-- publish_partner_profile is retired for clients (20261205191000); grant it back here
-- to keep testing the legacy publish path against the revision token.
grant execute on function public.publish_partner_profile(uuid) to authenticated;

create function pg_temp.rev(p_org uuid) returns timestamptz language sql as
  $$select updated_at from public.organization_partner_profiles where organization_id = p_org$$;
create function pg_temp.keep(p_name text, p_ts timestamptz) returns void language sql as
  $$insert into n1_tok values (p_name, p_ts) on conflict (name) do update set ts = excluded.ts$$;
create function pg_temp.tok(p_name text) returns timestamptz language sql as $$select ts from n1_tok where name = p_name$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);

-- Create vs update ---------------------------------------------------------------
select lives_ok($$select pg_temp.keep('t1', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"public_description":"Grooming and walks."}', null)))$$,
  'a null revision creates a new profile');
select is(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('t1'),
  'the returned token is the stored revision');
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000011', '{"public_about":"x"}', null)$$,
  '22023', 'A save of an existing profile states the revision it read',
  'a create against an existing profile keeps L3''s exact error, which M3 treats as stale');
select lives_ok($$select pg_temp.keep('t2', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"public_about":"Family run."}', pg_temp.tok('t1'))))$$,
  'an update states the revision it read');
select ok(pg_temp.tok('t2') > pg_temp.tok('t1'), 'each save moves the revision forward');
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000011', '{"public_about":"Old tab"}', pg_temp.tok('t1'))$$,
  '40001', null, 'a stale snapshot is refused');

-- Legacy direct profile writes are server-revisioned ------------------------------------
select lives_ok($$update public.organization_partner_profiles set public_about = 'Legacy edit'
  where organization_id = '3e000000-0000-4000-8000-000000000011'$$, 'the legacy direct profile edit still works');
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('t2'),
  'a legacy profile edit that omits updated_at still advances the revision');
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000011', '{"public_about":"Overwrite"}', pg_temp.tok('t2'))$$,
  '40001', null, 'a token read before a legacy edit is stale');
select pg_temp.keep('t3', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
update public.organization_partner_profiles set public_about = 'Spoof', updated_at = pg_temp.tok('t2')
where organization_id = '3e000000-0000-4000-8000-000000000011';
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('t3'),
  'a writer cannot set the revision back to an old token');

-- Every saved section advances the revision when written directly ---------------------
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
insert into public.organization_private_contacts(organization_id, primary_contact_name)
values ('3e000000-0000-4000-8000-000000000011', 'Pat');
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy private-contact write advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
insert into public.organization_categories(organization_id, category_id)
select '3e000000-0000-4000-8000-000000000011', id from n1_cat where code = 'grooming';
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy category insert advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
delete from public.organization_categories where organization_id = '3e000000-0000-4000-8000-000000000011';
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy category delete advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
insert into public.organization_social_links(organization_id, platform, url)
values ('3e000000-0000-4000-8000-000000000011', 'instagram', 'https://instagram.com/n1');
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy social-link write advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
insert into public.organization_business_hours(organization_id, day_of_week, is_closed)
values ('3e000000-0000-4000-8000-000000000011', 0, true);
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy hours write advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
update public.organizations set website_url = 'https://n1.example.org' where id = '3e000000-0000-4000-8000-000000000011';
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a legacy organization contact edit advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
update public.organizations set logo_path = '3e000000-0000-4000-8000-000000000011/logo.png' where id = '3e000000-0000-4000-8000-000000000011';
select is(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('s'),
  'a logo change does not advance the revision (M3 keeps logo upload separate)');
update public.organizations set website_url = 'https://n1.example.org' where id = '3e000000-0000-4000-8000-000000000011';
select is(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('s'),
  'rewriting identical contact values does not advance the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
select public.publish_partner_profile('3e000000-0000-4000-8000-000000000011');
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'the legacy publish call advances the revision');
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
insert into public.organization_social_links(organization_id, platform, url)
values ('3e000000-0000-4000-8000-000000000012', 'instagram', 'https://instagram.com/other');
select is(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('s'),
  'another organization''s section write does not touch this revision');
select is((select count(*)::integer from public.organization_partner_profiles where organization_id = '3e000000-0000-4000-8000-000000000012'), 0,
  'a section write never creates a profile row');

-- Platform moderation and moderated profiles --------------------------------------------
set local role postgres;
select pg_temp.keep('s', pg_temp.rev('3e000000-0000-4000-8000-000000000011'));
update public.organization_partner_profiles set publication_status = 'suspended', publication_reason = 'Review'
where organization_id = '3e000000-0000-4000-8000-000000000011';
select ok(pg_temp.rev('3e000000-0000-4000-8000-000000000011') > pg_temp.tok('s'), 'a moderation change advances the revision');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select lives_ok($$insert into public.organization_categories(organization_id, category_id)
  select '3e000000-0000-4000-8000-000000000011', id from n1_cat where code = 'walking'$$,
  'an owner''s legacy category write on a suspended profile still succeeds');
set local role postgres;
update public.organization_partner_profiles set publication_status = 'draft', publication_reason = null
where organization_id = '3e000000-0000-4000-8000-000000000011';

-- Section-only saves return a consistent token -------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select lives_ok($$select pg_temp.keep('t4', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"contacts":{"primary_contact_name":"Sam"}}',
    pg_temp.rev('3e000000-0000-4000-8000-000000000011'))))$$,
  'a contacts-only save succeeds with the current token');
select is(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('t4'),
  'the returned token matches the stored revision after section triggers fire');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select lives_ok($$select pg_temp.keep('t5', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"public_about":"Publisher copy"}', pg_temp.tok('t4'))))$$,
  'a publisher copy save works with the token');

select lives_ok($$select pg_temp.keep('t5b', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"species_served":null}', pg_temp.tok('t5'))))$$,
  'species_served null is accepted (review follow-up)');
select is((select species_served from public.organization_partner_profiles where organization_id = '3e000000-0000-4000-8000-000000000011'),
  '{}'::text[], 'species_served null clears the list');
select pg_temp.keep('t5', pg_temp.tok('t5b'));

-- Deleted and recreated rows -------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
delete from public.organization_partner_profiles where organization_id = '3e000000-0000-4000-8000-000000000011';
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000011', '{"public_about":"From an old tab"}', pg_temp.tok('t5'))$$,
  '40001', 'The profile changed since it was read', 'a token for a deleted profile is stale (M3 finding)');
select is((select count(*)::integer from public.organization_partner_profiles where organization_id = '3e000000-0000-4000-8000-000000000011'), 0,
  'the stale save did not re-create the deleted profile');
select lives_ok($$select pg_temp.keep('t6', (select profile_updated_at from public.save_partner_profile(
    '3e000000-0000-4000-8000-000000000011', '{"public_description":"Started again."}', null)))$$,
  'an explicit create (null token) after the deletion works');
delete from public.organization_partner_profiles where organization_id = '3e000000-0000-4000-8000-000000000011';
insert into public.organization_partner_profiles(organization_id, public_description, updated_at)
values ('3e000000-0000-4000-8000-000000000011', 'Recreated by a legacy client', pg_temp.tok('t6'));
select isnt(pg_temp.rev('3e000000-0000-4000-8000-000000000011'), pg_temp.tok('t6'),
  'a recreated row gets a new server revision, even if the writer supplies the old one');
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000011', '{"public_about":"Old tab"}', pg_temp.tok('t6'))$$,
  '40001', null, 'a token from before a delete and re-create is stale');
select throws_ok($$select * from public.save_partner_profile('3e000000-0000-4000-8000-000000000012', '{"public_about":"Phantom"}', pg_temp.tok('t6'))$$,
  '40001', null, 'a token for a profile that never existed is refused, not turned into a create');

-- Privileges -----------------------------------------------------------------------------
reset role;
select ok(not has_function_privilege('authenticated', 'private.n1_advance_profile_revision()', 'EXECUTE')
      and not has_function_privilege('anon', 'private.n1_profile_revision()', 'EXECUTE'),
  'clients cannot call the revision functions');
select ok((select bool_and(exists(select 1 from unnest(p.proconfig) c where c = 'search_path=""'))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname like 'n1\_%'),
  'the revision functions pin an empty search_path');

select * from finish();
rollback;

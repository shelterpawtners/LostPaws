-- SP-1 (#513): a shelter drafts, approves and publishes its own page. Synthetic
-- data only; everything is rolled back.
-- Actors: 10..05 platform administrator, 10..03 QA partner (the claimant),
-- 10..02 another signed-in person.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

select ok(not has_table_privilege('anon', 'public.directory_listing_pages', 'select'), 'anon cannot read the table');
select ok(not has_table_privilege('authenticated', 'public.directory_listing_pages', 'update'), 'clients cannot write the table');
select ok(not has_function_privilege('anon', 'public.publish_directory_listing_page(uuid, timestamptz, boolean)', 'execute'), 'anon cannot publish');

create temp table t_ids(k text primary key, v uuid);
create temp table t_at(k text primary key, v timestamptz);
grant all on t_ids, t_at to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select 'l', public.upsert_directory_listing(
  '{"display_name":"SP1 Test Shelter","organization_type_code":"shelter","city":"Royal Oak"}'::jsonb);
reset role;
with o as (
  insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000003', 'shelter', 'shelter', 'SP1 Test Shelter', 'draft') returning id)
insert into t_ids select 'o', id from o;
insert into public.organization_memberships(organization_id, user_id, role, status)
values ((select v from t_ids where k = 'o'), '10000000-0000-0000-0000-000000000003', 'owner', 'active');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{}')$$,
  '42501', null, 'an unclaimed listing has no editor');
reset role;
update public.organization_directory_listings set listing_status = 'claimed', organization_id = (select v from t_ids where k = 'o')
  where id = (select v from t_ids where k = 'l');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{}')$$,
  '42501', null, 'another person cannot edit');
select throws_ok($$select * from public.directory_listing_page_draft((select v from t_ids where k = 'l'))$$,
  '42501', null, 'another person cannot read the draft');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{"nope":{}}')$$,
  '22023', null, 'unknown sections are refused');
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{"links":{"donate":"http://x.example"}}')$$,
  '22023', null, 'links must be https');
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{"brand":{"logo":"someone-else/a.png"}}')$$,
  '22023', null, 'images must belong to the page');
insert into t_at select 'd', public.save_directory_listing_page_draft((select v from t_ids where k = 'l'),
  jsonb_build_object('brand', jsonb_build_object('logo', (select v from t_ids where k = 'l')::text || '/logo.png', 'color', '#123456'),
    'status', '{"adoptable_dogs":4,"dog_space":"full"}'::jsonb,
    'needs', '[{"label":"Towels","priority":"urgent"}]'::jsonb));

set local role anon;
select is((select count(*) from public.public_directory_listing_page((select v from t_ids where k = 'l'))), 0::bigint,
  'a draft is not public');
select ok(not public.shelter_page_media_is_public((select v from t_ids where k = 'l')::text || '/logo.png'), 'a draft image is not public');

set local role authenticated;
select throws_ok($$select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), false)$$,
  '22023', null, 'publishing needs the confirmation');
select throws_ok($$select public.publish_directory_listing_page((select v from t_ids where k = 'l'), now() - interval '1 day', true)$$,
  '40001', null, 'a stale review cannot publish');
select lives_ok($$select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), true)$$,
  'the shelter publishes');

set local role anon;
select is((select content #>> '{status,dog_space}' from public.public_directory_listing_page((select v from t_ids where k = 'l'))),
  'full', 'fresh status is public');
select ok(public.shelter_page_media_is_public((select v from t_ids where k = 'l')::text || '/logo.png'), 'a published image is public');

reset role;
update public.directory_listing_pages set published_at = now() - interval '20 days' where listing_id = (select v from t_ids where k = 'l');
set local role anon;
select ok((select not content ? 'status' and not (content->'needs'->0) ? 'priority'
  from public.public_directory_listing_page((select v from t_ids where k = 'l'))), 'old status and urgency drop off');

set local role authenticated;
select lives_ok($$select public.withdraw_directory_listing_page((select v from t_ids where k = 'l'))$$, 'the shelter unpublishes');
set local role anon;
select is((select count(*) from public.public_directory_listing_page((select v from t_ids where k = 'l'))), 0::bigint,
  'a withdrawn page is gone');

-- Refusals found in review.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{}')$$,
  '40001', null, 'a save cannot overwrite a newer draft');
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{"needs":["towels"]}')$$,
  '22023', null, 'list items must be objects');
select throws_ok($$select public.save_directory_listing_page_draft((select v from t_ids where k = 'l'), '{"links":{"other":"https://x.example"}}')$$,
  '22023', null, 'only the known links');

select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), true);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select public.withdraw_directory_listing_page((select v from t_ids where k = 'l'));
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), true)$$,
  '42501', null, 'a takedown holds');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select public.release_directory_listing_page_hold((select v from t_ids where k = 'l'));
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), true);

reset role;
select throws_ok($$delete from public.directory_listing_page_approvals$$, null, 'Record is append-only', 'approvals cannot be erased');
update public.organizations set status = 'suspended' where id = (select v from t_ids where k = 'o');
set local role anon;
select is((select count(*) from public.public_directory_listing_page((select v from t_ids where k = 'l'))), 0::bigint,
  'a suspended organization has no public page');
set local role authenticated;
select throws_ok($$select public.publish_directory_listing_page((select v from t_ids where k = 'l'), (select v from t_at where k = 'd'), true)$$,
  '42501', null, 'a suspended organization cannot publish');
reset role;
update public.organizations set status = 'draft' where id = (select v from t_ids where k = 'o');
update public.organization_directory_listings set listing_status = 'suppressed' where id = (select v from t_ids where k = 'l');
update public.organization_directory_listings set listing_status = 'claimed' where id = (select v from t_ids where k = 'l');
set local role anon;
select is((select count(*) from public.public_directory_listing_page((select v from t_ids where k = 'l'))), 0::bigint,
  'a restored listing needs a new approval');

select * from finish();
rollback;

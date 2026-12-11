-- LP-1 (#543): how to adopt, ways to help and where to follow on a public
-- directory listing. Synthetic data only; everything is rolled back.
-- Actors: 10..05 platform administrator, 10..03 QA partner (not an admin).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Privileges.
select ok(not has_table_privilege('anon', 'public.directory_listing_profile_items', 'select'),
  'anon cannot read the table directly');
select ok(not has_table_privilege('authenticated', 'public.directory_listing_profile_items', 'insert'),
  'signed-in people cannot write the table directly');
select ok(has_function_privilege('anon', 'public.public_directory_listing_profile(uuid)', 'execute'),
  'anon can read a listing profile');
select ok(not has_function_privilege('anon', 'public.set_directory_listing_profile(uuid, jsonb)', 'execute'),
  'anon cannot write a listing profile');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select k, public.upsert_directory_listing(j) from (values
  ('open', '{"display_name":"LP1 Open Shelter","organization_type_code":"shelter","city":"Royal Oak"}'::jsonb),
  ('sup', '{"display_name":"LP1 Hidden Shelter","organization_type_code":"shelter","city":"Royal Oak"}'),
  ('demo', '{"display_name":"LP1 Demo Shelter","organization_type_code":"shelter","city":"Royal Oak","is_demo":true}')) x(k, j);

select is(public.set_directory_listing_profile((select v from t_ids where k = 'open'), $$[
  {"section_code":"follow","item_kind":"facebook","url":"https://www.facebook.com/lp1","source_url":"https://lp1.example/about","checked_at":"2026-12-11T00:00:00Z"},
  {"section_code":"adopt","item_kind":"fee","text_value":"Cats $57.50","sort_order":2,"source_url":"https://lp1.example/adopt","checked_at":"2026-12-11T00:00:00Z"},
  {"section_code":"adopt","item_kind":"hours","text_value":"Tue to Sat, 10 AM to 4 PM","sort_order":1,"source_url":"https://lp1.example/adopt","checked_at":"2026-12-11T00:00:00Z"},
  {"section_code":"help","item_kind":"donate","url":"https://lp1.example/donate","source_url":"https://lp1.example/about","checked_at":"2026-12-11T00:00:00Z"}
]$$::jsonb), 4, 'an administrator sets four items');
select is(public.set_directory_listing_profile((select v from t_ids where k = 'sup'),
  '[{"section_code":"adopt","item_kind":"hours","text_value":"By appointment","source_url":"https://lp1.example/x","checked_at":"2026-12-11T00:00:00Z"}]'),
  1, 'a second listing gets one item');
select is(public.set_directory_listing_profile((select v from t_ids where k = 'demo'),
  '[{"section_code":"adopt","item_kind":"hours","text_value":"By appointment","source_url":"https://lp1.example/x","checked_at":"2026-12-11T00:00:00Z"}]'),
  1, 'a demo listing gets one item');

select throws_ok($$select public.set_directory_listing_profile((select v from t_ids where k = 'open'),
  '[{"section_code":"adopt","item_kind":"facebook","url":"https://facebook.com/x","source_url":"https://x.example","checked_at":"2026-12-11T00:00:00Z"}]')$$,
  '23514', null, 'a kind must belong to its section');
select throws_ok($$select public.set_directory_listing_profile((select v from t_ids where k = 'open'),
  '[{"section_code":"help","item_kind":"donate","url":"http://insecure.example","source_url":"https://x.example","checked_at":"2026-12-11T00:00:00Z"}]')$$,
  '23514', null, 'links must be https');
select throws_ok($$select public.set_directory_listing_profile((select v from t_ids where k = 'open'),
  '[{"section_code":"adopt","item_kind":"includes","text_value":"A certified partner shelter","source_url":"https://x.example","checked_at":"2026-12-11T00:00:00Z"}]')$$,
  '22023', null, 'text may not claim the organization joined or is endorsed');
select is((select count(*)::int from public.public_directory_listing_profile((select v from t_ids where k = 'open'))), 4,
  'a failed write leaves the earlier set in place');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.set_directory_listing_profile((select v from t_ids where k = 'open'), '[]')$$,
  null, null, 'a non-administrator cannot write a profile');

set local role postgres;
update public.organization_directory_listings set listing_status = 'suppressed' where id = (select v from t_ids where k = 'sup');

set local role anon;
select results_eq($$select section_code, item_kind, text_value, url, source_url
                    from public.public_directory_listing_profile((select v from t_ids where k = 'open'))$$,
  $$values ('adopt'::text, 'hours'::text, 'Tue to Sat, 10 AM to 4 PM'::text, null::text, 'https://lp1.example/adopt'::text),
           ('adopt', 'fee', 'Cats $57.50', null, 'https://lp1.example/adopt'),
           ('help', 'donate', null, 'https://lp1.example/donate', 'https://lp1.example/about'),
           ('follow', 'facebook', null, 'https://www.facebook.com/lp1', 'https://lp1.example/about')$$,
  'anon reads the public profile in section and sort order');
select is((select count(*)::int from public.public_directory_listing_profile((select v from t_ids where k = 'sup'))), 0,
  'a hidden listing shows no profile');
select is((select count(*)::int from public.public_directory_listing_profile((select v from t_ids where k = 'demo'))), 0,
  'a demo listing shows no profile');

set local role postgres;
select is((select count(*)::int from private.audit_events where action = 'directory_listing.profile_set'
             and target_id = (select v from t_ids where k = 'open')), 1,
  'each accepted write leaves one audit event');

select * from finish();
rollback;

-- PD-4 (#513): paged, type-filtered public directory listing read.
-- Synthetic data only (example.org sources); everything is rolled back.
-- Actors (seed): 10..05 platform administrator; anon for the public read.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

select ok(to_regprocedure('public.public_directory_listings(text,text,text,text,integer)') is null,
  'the unpaged signature is gone');
select ok(has_function_privilege('anon', 'public.public_directory_listings(text,text,text,text,integer,text[],integer)', 'execute'),
  'anon can run the paged read');

-- 100 shelters and 50 rescues, published, all named "PD4 ...".
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((public.import_directory_listings('pd4-test',
  (select jsonb_agg(jsonb_build_object(
     'listing_key', 'mi-pd4-' || lpad(i::text, 3, '0'),
     'display_name', 'PD4 ' || case when i <= 100 then 'Shelter ' else 'Rescue ' end || lpad(i::text, 3, '0'),
     'organization_type_code', case when i <= 100 then 'shelter' else 'rescue' end,
     'city', 'Pageville', 'state_province', 'MI', 'postal_code', '49999',
     'source_url', 'https://example.org/pd4', 'checked_on', '2026-12-13'))
   from generate_series(1, 150) i),
  true) ->> 'created')::int, 150, 'fixture: 150 published listings');
reset role;

set local role anon;
select results_eq(
  $$select count(*)::int, min(total_count)::int, min(shelter_count)::int, min(rescue_count)::int
    from public.public_directory_listings(p_query => 'pd4', p_organization_types => '{shelter,rescue}', p_limit => 100)$$,
  $$values (100, 150, 100, 50)$$,
  'first page: 100 rows, with true totals per type');
select is((select count(*)::int from public.public_directory_listings(p_query => 'pd4', p_limit => 100, p_offset => 100)),
  50, 'second page holds the remaining 50');
select is((select count(distinct listing_id)::int from (
    select listing_id from public.public_directory_listings(p_query => 'pd4', p_limit => 100)
    union all
    select listing_id from public.public_directory_listings(p_query => 'pd4', p_limit => 100, p_offset => 100)) x),
  150, 'pages do not overlap and together cover every listing');
select is((select array_agg(display_name order by display_name) from public.public_directory_listings(p_query => 'pd4', p_limit => 2, p_offset => 100)),
  array['PD4 Shelter 051', 'PD4 Shelter 052'], 'pages follow name order');
select results_eq(
  $$select count(*)::int, min(total_count)::int, min(shelter_count)::int, bool_and(organization_type_code = 'rescue')
    from public.public_directory_listings(p_query => 'pd4', p_organization_types => '{rescue}', p_limit => 100)$$,
  $$values (50, 50, 100, true)$$,
  'a type filter pages only that type and keeps the other type''s count');
select is((select count(*)::int from public.public_directory_listings(p_query => 'pd4', p_limit => 500)),
  100, 'the page size cap stays 100');
select is((select count(*)::int from public.public_directory_listings(p_query => 'pd4', p_limit => 10, p_offset => -5)),
  10, 'a negative offset reads from the start');
select is((select count(*)::int from public.public_directory_listings(p_query => 'pd4', p_offset => 400)),
  0, 'an offset past the end returns no rows');
select is((select count(*)::int from public.public_directory_listings(p_query => 'pd4 shelter 00')),
  9, 'callers passing only the original arguments still work (default page of 50)');
reset role;

-- A suppressed listing drops out of the rows and every count.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((public.set_directory_listing_status(
    (select id from public.organization_directory_listings where source_reference = 'mi-pd4-001'),
    'suppressed', 'PD4 test')).listing_status, 'suppressed', 'fixture: one shelter suppressed');
reset role;
set local role anon;
select results_eq(
  $$select min(total_count)::int, min(shelter_count)::int
    from public.public_directory_listings(p_query => 'pd4', p_organization_types => '{shelter,rescue}')$$,
  $$values (149, 99)$$,
  'suppressed listings are not shown or counted');
reset role;

select * from finish();
rollback;

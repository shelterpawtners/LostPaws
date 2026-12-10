-- R5 CB15 (#442): public_directory_listing(p_listing_id), the one-listing read
-- for the claimable page. Same visibility rule as public_directory_listings.
-- Synthetic data only; everything is rolled back.
-- Actors: 10..05 platform administrator (seed).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Privileges.
select ok(has_function_privilege('anon', 'public.public_directory_listing(uuid)', 'execute'), 'anon can read one listing');
select ok(has_function_privilege('authenticated', 'public.public_directory_listing(uuid)', 'execute'),
  'signed-in people can read one listing');
select ok((select prosecdef from pg_proc where oid = 'public.public_directory_listing(uuid)'::regprocedure),
  'the read is security definer');
select is((select array_agg(n order by n) from pg_proc p, unnest(p.proargnames) n
           where p.oid = 'public.public_directory_listing(uuid)'::regprocedure and n <> 'p_listing_id'),
  array['category', 'city', 'display_name', 'is_participating', 'listing_id', 'listing_status', 'organization_id',
        'organization_type_code', 'postal_code', 'public_email', 'public_phone', 'source_observed_at',
        'source_reference', 'source_system', 'state_province', 'street_address_1', 'website_url'],
  'the read returns listing facts only: no claim, claimant, evidence or verification columns');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select k, public.upsert_directory_listing(j) from (values
  ('open', '{"display_name":"CB15 Open Shelter","organization_type_code":"shelter","city":"Royal Oak","state_province":"MI","postal_code":"48067","street_address_1":"2 Main St","website_url":"https://open.example","public_phone":"248-555-0100","public_email":"hello@open.example","source_reference":"https://source.example/open","source_observed_at":"2026-12-01T12:00:00Z"}'::jsonb),
  ('key', '{"display_name":"CB15 Keyed Shelter","organization_type_code":"shelter","city":"Royal Oak","postal_code":"48067","source_reference":"import-row-7"}'),
  ('pend', '{"display_name":"CB15 Pending Shelter","organization_type_code":"shelter","city":"Royal Oak"}'),
  ('own', '{"display_name":"CB15 Claimed Shelter","organization_type_code":"shelter","city":"Royal Oak"}'),
  ('sup', '{"display_name":"CB15 Suppressed Shelter","organization_type_code":"shelter","city":"Royal Oak"}'),
  ('mrg', '{"display_name":"CB15 Merged Shelter","organization_type_code":"shelter","city":"Royal Oak"}'),
  ('demo', '{"display_name":"CB15 Demo Shelter","organization_type_code":"shelter","city":"Royal Oak","is_demo":true}')) x(k, j);

set local role postgres;
insert into t_ids select 'org', o.id from public.organizations o
  where o.status = 'active'
    and not exists (select 1 from public.organization_directory_listings l where l.organization_id = o.id)
  order by o.id limit 1;
update public.organization_directory_listings set listing_status = 'claim_pending' where id = (select v from t_ids where k = 'pend');
update public.organization_directory_listings set listing_status = 'claimed', organization_id = (select v from t_ids where k = 'org')
  where id = (select v from t_ids where k = 'own');
update public.organization_directory_listings set listing_status = 'suppressed' where id = (select v from t_ids where k = 'sup');
update public.organization_directory_listings set listing_status = 'merged', merged_into_listing_id = (select v from t_ids where k = 'open')
  where id = (select v from t_ids where k = 'mrg');

-- Visible listings, read anonymously.
set local role anon;
select results_eq($$select display_name, listing_status, street_address_1, organization_type_code, source_system,
                           source_reference, source_observed_at, public_email, website_url, public_phone, organization_id,
                           is_participating
                    from public.public_directory_listing((select v from t_ids where k = 'open'))$$,
  $$values ('CB15 Open Shelter'::text, 'unclaimed'::text, '2 Main St'::text, 'shelter'::text, 'manual'::text,
            'https://source.example/open'::text, '2026-12-01T12:00:00Z'::timestamptz, 'hello@open.example'::text,
            'https://open.example'::text, '248-555-0100'::text, null::uuid, false)$$,
  'an unclaimed listing returns its public facts, source and curated email');
select is((select source_reference from public.public_directory_listing((select v from t_ids where k = 'key'))), null::text,
  'a non-URL source reference is not exposed');
select is((select listing_status from public.public_directory_listing((select v from t_ids where k = 'pend'))), 'claim_pending',
  'a claim_pending listing is visible');
select results_eq($$select listing_status, organization_id, is_participating
                    from public.public_directory_listing((select v from t_ids where k = 'own'))$$,
  $$select 'claimed'::text, (select v from t_ids where k = 'org'), true$$,
  'a claimed listing shows its organization and participation');

-- Hidden or unknown ids return no row, not an error.
select is_empty($$select * from public.public_directory_listing((select v from t_ids where k = 'sup'))$$,
  'a suppressed listing returns no row');
select is_empty($$select * from public.public_directory_listing((select v from t_ids where k = 'mrg'))$$,
  'a merged listing returns no row');
select is_empty($$select * from public.public_directory_listing((select v from t_ids where k = 'demo'))$$,
  'a demo listing returns no row');
select is_empty($$select * from public.public_directory_listing('00000000-0000-0000-0000-00000000cb15')$$,
  'an unknown id returns no row');
select is_empty($$select * from public.public_directory_listing(null)$$, 'a null id returns no row');

-- Same answer for a signed-in reader.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select display_name from public.public_directory_listing((select v from t_ids where k = 'open'))), 'CB15 Open Shelter',
  'a signed-in reader gets the same listing');

select * from finish();
rollback;

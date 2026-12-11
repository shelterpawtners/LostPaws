-- PD-1 (#513): reviewed batch import of public listings and public-source
-- events, the publish step, and the public read rules. Synthetic data only
-- (example.org sources); everything is rolled back. No deferred triggers are
-- involved (listings and events have none).
-- Actors (seed): 10..01 guardian, 10..03 partner owner of org 20..01,
-- 10..05 platform administrator.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

create temp table t_r(k text primary key, v jsonb);
grant all on t_r to authenticated, anon;

-------------------------------------------------------------------------------
-- Reference data and privileges
-------------------------------------------------------------------------------
select is((select source_type from public.source_systems where code = 'public_research'), 'csv',
  'the public_research source system exists');
select is((select label from public.provenance_types where code = 'public_source'), 'Listed from public sources',
  'the public_source provenance exists');
select ok(not has_function_privilege('anon', 'public.import_directory_listings(text, jsonb, boolean, boolean)', 'execute'),
  'anon cannot run a listing import');
select ok(not has_function_privilege('anon', 'public.import_public_source_events(text, jsonb, boolean, boolean)', 'execute'),
  'anon cannot run an event import');
select ok(not has_function_privilege('anon', 'public.publish_directory_import(uuid)', 'execute'),
  'anon cannot publish an import');
select ok(has_function_privilege('anon', 'public.directory_listing_is_public(uuid)', 'execute'),
  'anon can evaluate listing visibility (events policy)');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.import_directory_listings('b', '[{"listing_key":"mi-x-y"}]')$$, '42501', null,
  'a signed-in non-administrator cannot import listings');
select throws_ok($$select public.publish_directory_import('00000000-0000-0000-0000-000000000000')$$, '42501', null,
  'a signed-in non-administrator cannot publish');

-------------------------------------------------------------------------------
-- First load: hidden, with rejects recorded
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select public.import_directory_listings('b', '[]')$$, '22023', null, 'an empty batch is refused');
select throws_ok($$select public.import_directory_listings('  ', '[{}]')$$, '22023', null, 'a batch must be named');

insert into t_r values ('load1', public.import_directory_listings('data/public-directory/michigan/organizations.csv@pd1test', $j$[
  {"listing_key":"mi-pd1-alpha-shelter","display_name":"PD1 Alpha Shelter","organization_type_code":"shelter","street_address":"1 Alpha St","city":"Royal Oak","state_province":"MI","postal_code":"48067","public_phone":"248-555-0101","public_email":"Hello@Alpha.example.org","website_url":"https://alpha.example.org/","source_url":"https://alpha.example.org/about","checked_on":"2026-12-09","mdard_registered":"yes","confidence":"high","notes":"research only"},
  {"listing_key":"mi-pd1-bravo-rescue","display_name":"PD1 Bravo Rescue","organization_type_code":"rescue","city":"Ferndale","state_province":"MI","postal_code":"48220","source_url":"https://bravo.example.org/","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-sierra-shelter","display_name":"PD1 Sierra Shelter","organization_type_code":"shelter","city":"Pontiac","state_province":"MI","postal_code":"48341","source_url":"https://sierra.example.org/","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-shop","display_name":"PD1 Pet Shop","organization_type_code":"pet_business","source_url":"https://shop.example.org/","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-nosource","display_name":"PD1 No Source","organization_type_code":"rescue","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-alpha-shelter","display_name":"PD1 Alpha Again","organization_type_code":"shelter","source_url":"https://alpha.example.org/","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-bad-email","display_name":"PD1 Bad Email","organization_type_code":"rescue","public_email":"not an email","source_url":"https://bad.example.org/","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-bad-date","display_name":"PD1 Bad Date","organization_type_code":"rescue","source_url":"https://date.example.org/","checked_on":"yesterday"},
  "not an object"
]$j$::jsonb));

select results_eq($$select (v->>'received')::int, (v->>'created')::int, (v->>'rejected')::int, v->>'status' from t_r where k = 'load1'$$,
  $$values (9, 3, 6, 'completed_with_errors'::text)$$, 'the first load creates three listings and rejects six rows');
select results_eq($$select r->>'key', split_part(r->>'reason', ':', 1) from t_r, jsonb_array_elements(v->'rows') r
                    where k = 'load1' and r->>'outcome' = 'rejected' order by 2$$,
  $$values ('mi-pd1-alpha-shelter'::text, 'duplicate_key_in_batch'::text), ('mi-pd1-bad-date', 'invalid_checked_on'),
           ('mi-pd1-bad-email', 'invalid_value'), ('mi-pd1-nosource', 'missing_source_url'), (null, 'not_an_object'),
           ('mi-pd1-shop', 'unsupported_organization_type')$$,
  'each reject names its row and reason (a failed check is caught per row)');
select results_eq($$select j.organization_id, j.import_type, j.source_reference, j.records_received, j.records_created,
                           j.records_rejected, j.error_summary like 'Rejected: %', jsonb_array_length(j.result_detail)
                    from public.import_jobs j where j.id = (select (v->>'import_job_id')::uuid from t_r where k = 'load1')$$,
  $$values (null::uuid, 'directory_listings'::text, 'data/public-directory/michigan/organizations.csv@pd1test'::text, 9, 3, 6, true, 9)$$,
  'one platform import job records the batch, totals, rejects and every row outcome');
select results_eq($$select listing_status, status_reason, provenance_code, source_url, source_observed_at, public_email, street_address_1
                    from public.organization_directory_listings where source_reference = 'mi-pd1-alpha-shelter'$$,
  $$values ('suppressed'::text, 'Imported from public sources; awaiting publication'::text, 'public_source'::text,
            'https://alpha.example.org/about'::text, '2026-12-09'::timestamptz, 'hello@alpha.example.org'::text, '1 Alpha St'::text)$$,
  'a new listing loads hidden, with public-source provenance, source URL and observation date');
set local role postgres;
select is((select count(*)::int from private.audit_events where action = 'public_directory.import'
           and target_id = (select (v->>'import_job_id')::uuid from t_r where k = 'load1')), 1, 'the load is audited');

insert into t_r select 'alpha', to_jsonb(id) from public.organization_directory_listings where source_reference = 'mi-pd1-alpha-shelter';
insert into t_r select 'bravo', to_jsonb(id) from public.organization_directory_listings where source_reference = 'mi-pd1-bravo-rescue';
insert into t_r select 'sierra', to_jsonb(id) from public.organization_directory_listings where source_reference = 'mi-pd1-sierra-shelter';

set local role anon;
select is_empty($$select * from public.public_directory_listing((select (v#>>'{}')::uuid from t_r where k = 'alpha'))$$,
  'an unpublished listing is not public');

-------------------------------------------------------------------------------
-- Re-run, publish, update
-------------------------------------------------------------------------------
set local role authenticated;
insert into t_r values ('load2', public.import_directory_listings('again', $j$[
  {"listing_key":"mi-pd1-alpha-shelter","display_name":"PD1 Alpha Shelter","organization_type_code":"shelter","street_address":"1 Alpha St","city":"Royal Oak","state_province":"MI","postal_code":"48067","public_phone":"248-555-0101","public_email":"hello@alpha.example.org","website_url":"https://alpha.example.org/","source_url":"https://alpha.example.org/about","checked_on":"2026-12-09"},
  {"listing_key":"mi-pd1-bravo-rescue","display_name":"PD1 Bravo Rescue","organization_type_code":"rescue","city":"Ferndale","state_province":"MI","postal_code":"48220","source_url":"https://bravo.example.org/","checked_on":"2026-12-09"}
]$j$::jsonb));
select results_eq($$select (v->>'unchanged')::int, (v->>'created')::int, (v->>'status') from t_r where k = 'load2'$$,
  $$values (2, 0, 'completed'::text)$$, 'loading the same rows again changes nothing');
select is((select count(*)::int from public.organization_directory_listings where source_reference like 'mi-pd1-%'), 3,
  'a re-run never duplicates a listing');

insert into t_r values ('pub1', public.publish_directory_import((select (v->>'import_job_id')::uuid from t_r where k = 'load1')));
select is((select (v->>'published')::int from t_r where k = 'pub1'), 3, 'publishing the job shows its three hidden listings');
select is((public.publish_directory_import((select (v->>'import_job_id')::uuid from t_r where k = 'load1'))->>'published')::int, 0,
  'publishing again changes nothing');

set local role anon;
select results_eq($$select listing_status, source_system, source_reference, organization_type_code, public_email
                    from public.public_directory_listing((select (v#>>'{}')::uuid from t_r where k = 'alpha'))$$,
  $$values ('unclaimed'::text, 'public_research'::text, 'https://alpha.example.org/about'::text, 'shelter'::text,
            'hello@alpha.example.org'::text)$$,
  'a published listing is public through the CB15 read, with its source URL (not the import key)');

set local role authenticated;
insert into t_r values ('load3', public.import_directory_listings('update', $j$[
  {"listing_key":"mi-pd1-alpha-shelter","display_name":"PD1 Alpha Shelter","organization_type_code":"shelter","street_address":"1 Alpha St","city":"Royal Oak","state_province":"MI","postal_code":"48067","public_phone":"248-555-0199","public_email":"hello@alpha.example.org","website_url":"https://alpha.example.org/","source_url":"https://alpha.example.org/about","checked_on":"2026-12-10"}
]$j$::jsonb));
select results_eq($$select r->>'outcome', l.public_phone, l.listing_status, l.import_job_id = (t.v->>'import_job_id')::uuid
                    from t_r t, jsonb_array_elements(t.v->'rows') r, public.organization_directory_listings l
                    where t.k = 'load3' and l.id = (r->>'listing_id')::uuid$$,
  $$values ('updated'::text, '248-555-0199'::text, 'unclaimed'::text, true)$$,
  'a changed row updates the visible listing in place and records the job');

-------------------------------------------------------------------------------
-- Never overwrite claimed or administrator-suppressed listings
-------------------------------------------------------------------------------
set local role postgres;
update public.organization_directory_listings set listing_status = 'claimed',
  organization_id = (select o.id from public.organizations o where o.status = 'active'
                     and not exists (select 1 from public.organization_directory_listings l where l.organization_id = o.id)
                     order by o.id limit 1)
where id = (select (v#>>'{}')::uuid from t_r where k = 'bravo');
set local role authenticated;
select is((public.set_directory_listing_status((select (v#>>'{}')::uuid from t_r where k = 'sierra'), 'suppressed', 'Closed per owner')).listing_status,
  'suppressed', 'an administrator suppresses a listing');
insert into t_r values ('load4', public.import_directory_listings('protect', $j$[
  {"listing_key":"mi-pd1-bravo-rescue","display_name":"PD1 Bravo Renamed","organization_type_code":"rescue","source_url":"https://bravo.example.org/","checked_on":"2026-12-10"},
  {"listing_key":"mi-pd1-sierra-shelter","display_name":"PD1 Sierra Renamed","organization_type_code":"shelter","source_url":"https://sierra.example.org/","checked_on":"2026-12-10"}
]$j$::jsonb));
select results_eq($$select r->>'key', r->>'outcome', r->>'reason' from t_r, jsonb_array_elements(v->'rows') r where k = 'load4' order by 1$$,
  $$values ('mi-pd1-bravo-rescue'::text, 'skipped'::text, 'claimed'::text), ('mi-pd1-sierra-shelter', 'skipped', 'suppressed')$$,
  'claimed and administrator-suppressed listings are skipped');
select results_eq($$select display_name, listing_status from public.organization_directory_listings
                    where source_reference in ('mi-pd1-bravo-rescue', 'mi-pd1-sierra-shelter') order by 1$$,
  $$values ('PD1 Bravo Rescue'::text, 'claimed'::text), ('PD1 Sierra Shelter', 'suppressed')$$,
  'a skipped listing keeps its facts and status');

-------------------------------------------------------------------------------
-- Hand-curated listings: link or reject, never duplicate
-------------------------------------------------------------------------------
insert into t_r values ('hand', to_jsonb(public.upsert_directory_listing(
  '{"display_name":"PD1 Hand Shelter","organization_type_code":"shelter","city":"Royal Oak","postal_code":"48067"}'::jsonb)));
insert into t_r values ('keyed', to_jsonb(public.upsert_directory_listing(
  '{"display_name":"PD1 Keyed Shelter","organization_type_code":"shelter","postal_code":"48067","source_reference":"https://keyed.example.org/"}'::jsonb)));
insert into t_r values ('load5', public.import_directory_listings('link', $j$[
  {"listing_key":"mi-pd1-hand-shelter","display_name":"PD1 Hand Shelter","organization_type_code":"shelter","city":"Royal Oak","postal_code":"48067","source_url":"https://hand.example.org/","checked_on":"2026-12-10"},
  {"listing_key":"mi-pd1-keyed-shelter","display_name":"PD1 Keyed Shelter","organization_type_code":"shelter","postal_code":"48067","source_url":"https://keyed.example.org/","checked_on":"2026-12-10"}
]$j$::jsonb));
select results_eq($$select r->>'key', r->>'outcome', r->>'reason', (r->>'listing_id')::uuid from t_r, jsonb_array_elements(v->'rows') r
                    where k = 'load5' order by 1$$,
  $$values ('mi-pd1-hand-shelter'::text, 'linked'::text, null::text, (select (v#>>'{}')::uuid from t_r where k = 'hand')),
           ('mi-pd1-keyed-shelter', 'rejected', 'matches_existing_listing', (select (v#>>'{}')::uuid from t_r where k = 'keyed'))$$,
  'an unkeyed hand-curated listing takes the key; a keyed one is reported, not duplicated');
select results_eq($$select source_reference, provenance_code, listing_status from public.organization_directory_listings
                    where id = (select (v#>>'{}')::uuid from t_r where k = 'hand')$$,
  $$values ('mi-pd1-hand-shelter'::text, 'public_source'::text, 'unclaimed'::text)$$,
  'a linked listing records the import key and provenance and stays visible');

-------------------------------------------------------------------------------
-- Import jobs are administrator-only
-------------------------------------------------------------------------------
select ok((select count(*) from public.import_jobs where import_type = 'directory_listings') >= 5,
  'administrators read platform import jobs');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::int from public.import_jobs where organization_id is null), 0,
  'other signed-in people cannot read platform import jobs');

-------------------------------------------------------------------------------
-- Public-source events
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_r values ('ev1', public.import_public_source_events('data/public-directory/michigan/events.csv@pd1test', $j$[
  {"event_key":"2099-06-01-pd1-alpha-adoption-day","title":"PD1 Alpha Adoption Day","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"adoption_event","starts_at":"2099-06-01T15:00:00Z","ends_at":"2099-06-01T19:00:00Z","venue":"Alpha Park","city":"Royal Oak","is_online":"false","event_url":"https://alpha.example.org/events/adoption-day","source_url":"https://alpha.example.org/events","checked_on":"2026-12-10"},
  {"event_key":"2099-06-02-pd1-ghost-fair","title":"PD1 Ghost Fair","organizer_listing_key":"mi-pd1-unknown","event_type":"adoption_event","starts_at":"2099-06-02T15:00:00Z","source_url":"https://ghost.example.org/","checked_on":"2026-12-10"},
  {"event_key":"2020-06-01-pd1-alpha-old-day","title":"PD1 Old Day","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"adoption_event","starts_at":"2020-06-01T15:00:00Z","source_url":"https://alpha.example.org/events","checked_on":"2026-12-10","status":"past"},
  {"event_key":"2099-06-03-pd1-alpha-gala","title":"PD1 Alpha Gala","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"gala","starts_at":"2099-06-03T15:00:00Z","source_url":"https://alpha.example.org/events","checked_on":"2026-12-10"},
  {"event_key":"2099-06-04-pd1-alpha-called-off","title":"PD1 Called Off","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"fundraiser","starts_at":"2099-06-04T15:00:00Z","source_url":"https://alpha.example.org/events","checked_on":"2026-12-10","status":"cancelled"}
]$j$::jsonb, true));
select results_eq($$select (v->>'created')::int, (v->>'skipped')::int, (v->>'rejected')::int from t_r where k = 'ev1'$$,
  $$values (1, 2, 2)$$, 'the event load creates one, skips past and cancelled, rejects unknown organizer and type');
select results_eq($$select r->>'key', r->>'outcome', r->>'reason' from t_r, jsonb_array_elements(v->'rows') r
                    where k = 'ev1' and r->>'outcome' <> 'created' order by 1$$,
  $$values ('2020-06-01-pd1-alpha-old-day'::text, 'skipped'::text, 'past_event'::text),
           ('2099-06-02-pd1-ghost-fair', 'rejected', 'organizer_not_listed'),
           ('2099-06-03-pd1-alpha-gala', 'rejected', 'unsupported_event_type'),
           ('2099-06-04-pd1-alpha-called-off', 'skipped', 'cancelled')$$,
  'each skipped or rejected event names its reason');

set local role anon;
select results_eq($$select source_kind, organization_id, directory_listing_id, category, source_url, event_url, service_area,
                           summary, published_at is not null
                    from public.events where source_reference = '2099-06-01-pd1-alpha-adoption-day'$$,
  $$values ('public_source'::text, null::uuid, (select (v#>>'{}')::uuid from t_r where k = 'alpha'), 'Adoption Event'::text,
            'https://alpha.example.org/events'::text, 'https://alpha.example.org/events/adoption-day'::text, 'Royal Oak'::text,
            'Adoption Event listed by PD1 Alpha Shelter in Royal Oak.'::text, true)$$,
  'anon reads a published public-source event, labelled with its listing and source');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select public.set_directory_listing_status((select (v#>>'{}')::uuid from t_r where k = 'alpha'), 'suppressed', 'PD1 test hide')$$,
  'an administrator hides the organizer listing');
set local role anon;
select is_empty($$select 1 from public.events where source_reference = '2099-06-01-pd1-alpha-adoption-day'$$,
  'a public-source event is hidden while its listing is hidden');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is_empty($$select 1 from public.events where source_reference = '2099-06-01-pd1-alpha-adoption-day'$$,
  'signed-in people do not see it either');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select public.set_directory_listing_status((select (v#>>'{}')::uuid from t_r where k = 'alpha'), 'visible', 'PD1 test show')$$,
  'an administrator shows the listing again');

insert into t_r values ('ev2', public.import_public_source_events('cancel', $j$[
  {"event_key":"2099-06-01-pd1-alpha-adoption-day","title":"PD1 Alpha Adoption Day","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"adoption_event","starts_at":"2099-06-01T15:00:00Z","ends_at":"2099-06-01T19:00:00Z","venue":"Alpha Park","city":"Royal Oak","event_url":"https://alpha.example.org/events/adoption-day","source_url":"https://alpha.example.org/events","checked_on":"2026-12-11","status":"cancelled"},
  {"event_key":"2099-07-01-pd1-alpha-clinic","title":"PD1 Alpha Clinic","organizer_listing_key":"mi-pd1-alpha-shelter","event_type":"clinic","starts_at":"2099-07-01T15:00:00Z","is_online":"yes","source_url":"https://alpha.example.org/events","checked_on":"2026-12-11"}
]$j$::jsonb));
select results_eq($$select r->>'outcome', e.status::text from t_r, jsonb_array_elements(v->'rows') r, public.events e
                    where k = 'ev2' and e.id = (r->>'event_id')::uuid order by e.starts_at$$,
  $$values ('updated'::text, 'suspended'::text), ('created', 'draft')$$,
  'a cancelled event is suspended in place; an unpublished load creates a draft');
set local role anon;
select is_empty($$select 1 from public.events where source_reference like '2099-0%-pd1-alpha-%'$$,
  'neither the cancelled nor the draft event is public');
set local role authenticated;
select is((public.publish_directory_import((select (v->>'import_job_id')::uuid from t_r where k = 'ev2'))->>'published')::int, 1,
  'publishing the event job publishes its draft');
set local role anon;
select results_eq($$select title, is_online, summary from public.events where source_reference like '2099-0%-pd1-alpha-%'$$,
  $$values ('PD1 Alpha Clinic'::text, true, 'Vaccine/Wellness Clinic listed by PD1 Alpha Shelter, online.'::text)$$,
  'the published event is public');

-------------------------------------------------------------------------------
-- Members' events are unchanged and cannot become public-source
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select lives_ok($$insert into public.events(organization_id, created_by, audience, category, title, summary)
                  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'Adoption Event', 'PD1 Member Event', 'x')$$,
  'a member organization still creates its own event');
select throws_ok($$insert into public.events(created_by, audience, category, title, summary, source_kind, directory_listing_id,
                                             source_url, source_observed_at, source_system_id, source_reference)
                   values ('10000000-0000-0000-0000-000000000003', 'both', 'Adoption Event', 'PD1 Fake', 'x', 'public_source',
                           (select (v#>>'{}')::uuid from t_r where k = 'alpha'), 'https://fake.example.org/', now(),
                           (select id from public.source_systems where code = 'public_research'), '2099-01-01-pd1-fake')$$,
  '42501', null, 'a member cannot write a public-source event');
update public.events set title = 'Hijacked' where source_reference = '2099-07-01-pd1-alpha-clinic';
select is((select title from public.events where source_reference = '2099-07-01-pd1-alpha-clinic'), 'PD1 Alpha Clinic',
  'a member cannot edit a public-source event');
set local role postgres;
select throws_ok($$insert into public.events(created_by, audience, category, title, summary, directory_listing_id)
                   values ('10000000-0000-0000-0000-000000000003', 'both', 'Adoption Event', 'PD1 Shape', 'x',
                           (select (v#>>'{}')::uuid from t_r where k = 'alpha'))$$,
  '23514', null, 'a member event cannot belong to a listing');

-------------------------------------------------------------------------------
-- Demo isolation
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_r values ('demo', public.import_directory_listings('demo', $j$[
  {"listing_key":"mi-pd1-demo-shelter","display_name":"PD1 Demo Shelter","organization_type_code":"shelter","source_url":"https://demo.example.org/","checked_on":"2026-12-10"}
]$j$::jsonb, true, true));
set local role anon;
select is_empty($$select * from public.public_directory_listing((select (r->>'listing_id')::uuid from t_r, jsonb_array_elements(v->'rows') r where k = 'demo'))$$,
  'a demo listing is never public, even when published');
set local role authenticated;
select is((public.import_directory_listings('mismatch', $j$[
  {"listing_key":"mi-pd1-demo-shelter","display_name":"PD1 Demo Shelter","organization_type_code":"shelter","source_url":"https://demo.example.org/","checked_on":"2026-12-10"}
]$j$::jsonb))#>>'{rows,0,reason}', 'demo_mismatch', 'a real load cannot overwrite a demo listing');

select * from finish();
rollback;

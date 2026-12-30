-- R5 CB13 (#442): CL-05 community programs and Royal Oak Locals, as decided
-- on #400 (2026-12-08). Every acceptance criterion of the contract plus the
-- stewardship rules. Synthetic data only; everything is rolled back.
-- Actors: 10..05 platform administrator (ShelterPawtners), 10..06 owner of
-- business A, 10..03 owner of business B and of a demo business, 10..01 a
-- resident who becomes steward, 10..07 nobody in particular.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

-------------------------------------------------------------------------------
-- Fixtures
-------------------------------------------------------------------------------
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo, logo_path) values
  ('2cb13000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'CB13 Oak Groomers', 'active', false,
   '2cb13000-0000-4000-8000-000000000001/logo.png'),
  ('2cb13000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'CB13 Bark Bakery', 'active', false, null),
  ('2cb13000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'CB13 Demo Shop', 'active', true, null);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2cb13000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2cb13000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('2cb13000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2cb13000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2cb13000-0000-4000-8000-000000000002', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.organization_locations(organization_id, location_type, city, state_province, postal_code, is_primary, created_by) values
  ('2cb13000-0000-4000-8000-000000000001', 'physical', 'Royal Oak', 'MI', '48067', true, '10000000-0000-0000-0000-000000000006');
insert into public.organization_partner_profiles(organization_id, public_description, business_model, publication_status) values
  ('2cb13000-0000-4000-8000-000000000001', 'Grooming in Royal Oak.', 'online', 'published');
-- A second synthetic program proves programs are isolated.
insert into public.community_programs(slug, name, summary, service_city, service_state, service_postal_codes) values
  ('cb13-test-town', 'CB13 Test Town Locals', 'Synthetic program for isolation tests.', 'Test Town', 'MI', array['49999']);
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

-- One live offer each for A and B.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'va', offer_version_id from public.create_structured_offer('2cb13000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Royal Oak bath","summary":"Bath","terms":"One per visit.","redemption_instructions":"Show the code","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'va'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'va')));
select public.publish_structured_offer((select v from t_ids where k = 'va'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'va')));
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids select 'vb', offer_version_id from public.create_structured_offer('2cb13000-0000-4000-8000-000000000002', 'pets',
  '{"title":"Bakery treat","summary":"Treat","terms":"One per visit.","redemption_instructions":"Show the code","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'vb'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'vb')));
select public.publish_structured_offer((select v from t_ids where k = 'vb'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'vb')));

-------------------------------------------------------------------------------
-- Privileges and seed
-------------------------------------------------------------------------------
select ok(has_function_privilege('anon', 'public.public_community_programs(text)', 'execute')
          and has_function_privilege('anon', 'public.public_community_participants(uuid,text)', 'execute')
          and has_function_privilege('anon', 'public.public_structured_offers(uuid,text,uuid,uuid)', 'execute'),
  'anon can read programs, participants and the marketplace');
select ok(not has_function_privilege('anon', 'public.request_community_participation(uuid,uuid,text)', 'execute')
          and not has_function_privilege('anon', 'public.invite_community_participant(uuid,uuid,text)', 'execute')
          and not has_function_privilege('anon', 'public.decide_community_participation(uuid,text,text)', 'execute')
          and not has_function_privilege('anon', 'public.provision_community_program(text)', 'execute')
          and not has_function_privilege('anon', 'public.grant_community_program_stewardship(uuid,uuid,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'public.end_community_program_stewardship(uuid,text)', 'execute'),
  'anon cannot change participation, programs or stewardship');
select ok(not has_table_privilege('anon', 'public.community_programs', 'select')
          and not has_table_privilege('authenticated', 'public.community_programs', 'insert')
          and not has_table_privilege('authenticated', 'public.community_programs', 'update')
          and not has_table_privilege('authenticated', 'public.community_program_stewardships', 'insert')
          and not has_table_privilege('authenticated', 'public.community_program_stewardships', 'update'),
  'no direct client writes to programs or stewardships');
set local role postgres;
select results_eq($$select name, service_city, service_state, service_postal_codes, status, organization_id from public.community_programs where slug = 'royal-oak'$$,
  $$values ('Royal Oak Locals'::text, 'Royal Oak'::text, 'MI'::text, array['48067','48073'], 'planned'::text, null::uuid)$$,
  'the Royal Oak Locals registry row is seeded by the migration, not yet provisioned');
select ok((select summary !~* '(city of|official|endorse|sponsored by the city)' from public.community_programs where slug = 'royal-oak'),
  'the seeded summary implies no city or civic endorsement (P-CL05-3)');
set local role anon;
select is((select count(*)::integer from public.public_community_programs()), 0, 'an unprovisioned program is not public');

-------------------------------------------------------------------------------
-- Provisioning: platform administrators only, idempotent, ShelterPawtners owns
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select public.provision_community_program('royal-oak')$$, '42501', 'Platform administrators only',
  'a business owner cannot provision a program');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name)
                   values ('10000000-0000-0000-0000-000000000006', 'community_program', 'community_program', 'Fake Locals')$$,
  '42501', null, 'a client cannot create a program organization directly');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids values ('p', public.provision_community_program('royal-oak'));
select is(public.provision_community_program('Royal-Oak'), (select v from t_ids where k = 'p'), 'provisioning again returns the same program');
insert into t_ids values ('t', public.provision_community_program('cb13-test-town'));
set local role postgres;
select results_eq($$select o.organization_type::text, o.organization_type_code, o.public_name, o.status::text, m.role, m.user_id
                    from public.organizations o join public.organization_memberships m on m.organization_id = o.id
                    where o.id = (select v from t_ids where k = 'p')$$,
  $$values ('community_program'::text, 'community_program'::text, 'Royal Oak Locals'::text, 'active'::text, 'owner'::text,
            '10000000-0000-0000-0000-000000000005'::uuid)$$,
  'the program is a community_program organization owned by the provisioning administrator');
select ok(exists(select 1 from private.audit_events where action = 'community_program.provision' and target_id = (select v from t_ids where k = 'p')),
  'provisioning is audited');
set local role anon;
select results_eq($$select slug, name, city, state_province, postal_codes, operated_by, steward_credit, steward_organization_id
                    from public.public_community_programs('royal-oak')$$,
  $$select 'royal-oak'::text, 'Royal Oak Locals'::text, 'Royal Oak'::text, 'MI'::text, array['48067','48073'], 'ShelterPawtners'::text,
           null::text, null::uuid$$,
  'anon reads the program: run by ShelterPawtners, no steward yet');
select is((select program_id from public.public_community_programs('royal-oak')), (select v from t_ids where k = 'p'),
  'program_id is the program organization id');

-------------------------------------------------------------------------------
-- A program is never a business
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok(format($$select * from public.set_organization_market_side(%L, 'pets', 'activate')$$, (select v from t_ids where k = 'p')),
  '42501', 'Only business organizations can join a marketplace side', 'a program cannot join a marketplace side, so it cannot publish offers');
select throws_ok($$select public.upsert_directory_listing('{"display_name":"Locals Listing","organization_type_code":"community_program"}')$$,
  '23514', null, 'a directory listing can never be a program');
set local role postgres;
select throws_ok(format($$insert into public.organization_partner_profiles(organization_id, public_description, business_model, publication_status)
                          values (%L, 'x', 'online', 'draft')$$, (select v from t_ids where k = 'p')),
  '23514', 'A community program cannot have a business profile', 'a program cannot have a business profile');
set local role anon;
select is((select count(*)::integer from public.public_partner_directory() where organization_id in (select v from t_ids where k in ('p','t'))), 0,
  'programs never appear in the partner directory');

-------------------------------------------------------------------------------
-- Request: the business asks, the program decides
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok(format($$insert into public.organization_relationships(source_organization_id, target_organization_id, relationship_type_code,
                          status, initiated_by_side, created_by) values ('2cb13000-0000-4000-8000-000000000001', %L, 'community_participant',
                          'active', 'source', '10000000-0000-0000-0000-000000000006')$$, (select v from t_ids where k = 'p')),
  '42501', null, 'a business cannot make itself a participant by direct write');
insert into t_ids select 'ra', relationship_id from public.request_community_participation((select v from t_ids where k = 'p'),
  '2cb13000-0000-4000-8000-000000000001', 'We groom shelter dogs at cost.');
select results_eq($$select status, changed from public.request_community_participation((select v from t_ids where k = 'p'), '2cb13000-0000-4000-8000-000000000001')$$,
  $$values ('pending'::text, false)$$, 'requesting again is idempotent while pending');
select is((select relationship_id from public.request_community_participation((select v from t_ids where k = 'p'), '2cb13000-0000-4000-8000-000000000001')),
  (select v from t_ids where k = 'ra'), 'the same pending request is returned');
select throws_ok(format($$select * from public.decide_community_participation(%L, 'accept')$$, (select v from t_ids where k = 'ra')),
  '42501', 'Waiting for the other side to decide', 'the requesting business cannot accept its own request');
update public.organization_relationships set status = 'active' where id = (select v from t_ids where k = 'ra');
select is((select status from public.organization_relationships where id = (select v from t_ids where k = 'ra')), 'pending',
  'a business cannot activate its request by direct update');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(format($$select * from public.request_community_participation(%L, '2cb13000-0000-4000-8000-000000000001')$$, (select v from t_ids where k = 'p')),
  '42501', null, 'another business cannot request for A');
select throws_ok(format($$select * from public.request_community_participation(%L, '2cb13000-0000-4000-8000-000000000003')$$, (select v from t_ids where k = 'p')),
  '22023', 'Demo organizations cannot join a program', 'a demo business cannot join a real program');
set local role anon;
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 'p'))), 0,
  'a pending request is not public');
select is((select count(*)::integer from public.public_structured_offers(p_community_id => (select v from t_ids where k = 'p'))), 0,
  'the community marketplace filter shows nothing before acceptance');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq(format($$select status, changed from public.decide_community_participation(%L, 'accept')$$, (select v from t_ids where k = 'ra')),
  $$values ('active'::text, true)$$, 'the program accepts the request');
select results_eq(format($$select status, changed from public.decide_community_participation(%L, 'accept')$$, (select v from t_ids where k = 'ra')),
  $$values ('active'::text, false)$$, 'accepting again changes nothing');
set local role anon;
select results_eq($$select organization_id, business_name, organization_type, city, logo_path, has_public_profile, has_live_offers
                    from public.public_community_participants((select v from t_ids where k = 'p'))$$,
  $$values ('2cb13000-0000-4000-8000-000000000001'::uuid, 'CB13 Oak Groomers'::text, 'pet_business'::text, 'Royal Oak'::text,
            '2cb13000-0000-4000-8000-000000000001/logo.png'::text, true, true)$$,
  'anon sees the supporting business: name, logo, city, profile link and live offers');
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 'p'), 'services')), 0,
  'the market side filter narrows participants');
select results_eq($$select organization_id from public.public_structured_offers(p_community_id => (select v from t_ids where k = 'p'))$$,
  $$values ('2cb13000-0000-4000-8000-000000000001'::uuid)$$, 'the community marketplace filter shows only participants'' offers');
select ok((select count(*) from public.public_structured_offers() where organization_id in ('2cb13000-0000-4000-8000-000000000001', '2cb13000-0000-4000-8000-000000000002')) = 2,
  'without the filter the marketplace is unchanged');

-------------------------------------------------------------------------------
-- Invitation: the program asks, the business decides
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok(format($$select * from public.invite_community_participant(%L, '2cb13000-0000-4000-8000-000000000002')$$, (select v from t_ids where k = 'p')),
  '42501', null, 'a participating business cannot invite others');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select 'rb', relationship_id from public.invite_community_participant((select v from t_ids where k = 'p'), '2cb13000-0000-4000-8000-000000000002');
set local role anon;
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 'p'))), 1,
  'a program cannot add a business without the business''s acceptance');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(format($$select status, changed from public.decide_community_participation(%L, 'decline', 'Not now')$$, (select v from t_ids where k = 'rb')),
  $$values ('declined'::text, true)$$, 'the invited business declines');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
update t_ids set v = (select relationship_id from public.invite_community_participant((select v from t_ids where k = 'p'), '2cb13000-0000-4000-8000-000000000002')) where k = 'rb';
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(format($$select status, changed from public.decide_community_participation(%L, 'accept')$$, (select v from t_ids where k = 'rb')),
  $$values ('active'::text, true)$$, 'after a decline the program can invite again, and the business accepts');
set local role anon;
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 'p'))), 2, 'both businesses now support the program');

-------------------------------------------------------------------------------
-- Isolation between programs
-------------------------------------------------------------------------------
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 't'))), 0,
  'participation in Royal Oak does not show in another program');
select is((select count(*)::integer from public.public_structured_offers(p_community_id => (select v from t_ids where k = 't'))), 0,
  'another program''s marketplace filter is empty');
select is((select count(*)::integer from public.public_community_programs()), 2, 'both active programs are listed');

-------------------------------------------------------------------------------
-- Ending participation
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq(format($$select status, changed from public.decide_community_participation(%L, 'end', 'Closing the shop')$$, (select v from t_ids where k = 'ra')),
  $$values ('inactive'::text, true)$$, 'the business ends its own participation');
select ok((select ends_at > starts_at from public.organization_relationships where id = (select v from t_ids where k = 'ra')),
  'ended participation records its end');
set local role anon;
select is((select count(*)::integer from public.public_community_participants((select v from t_ids where k = 'p'))
           where organization_id = '2cb13000-0000-4000-8000-000000000001'), 0, 'ended participation leaves the public list');
select results_eq($$select organization_id from public.public_structured_offers(p_community_id => (select v from t_ids where k = 'p'))$$,
  $$values ('2cb13000-0000-4000-8000-000000000002'::uuid)$$, 'ended participation leaves the community marketplace filter');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq(format($$select status, changed from public.request_community_participation(%L, '2cb13000-0000-4000-8000-000000000001')$$, (select v from t_ids where k = 'p')),
  $$values ('pending'::text, true)$$, 'a business can ask again after ending');
set local role postgres;
select ok((select count(distinct action) = 5 from private.audit_events
           where action like 'community_participation.%' and context->>'program_id' = (select v from t_ids where k = 'p')::text),
  'participation changes are audited');

-------------------------------------------------------------------------------
-- Stewardship: a resident "adopts" the program
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok(format($$select public.grant_community_program_stewardship(%L, '10000000-0000-0000-0000-000000000001', 'Oak Street Neighbors')$$, (select v from t_ids where k = 'p')),
  '42501', 'Platform administrators only', 'only ShelterPawtners grants stewardship');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids values ('s1', public.grant_community_program_stewardship((select v from t_ids where k = 'p'), '10000000-0000-0000-0000-000000000001', ' Oak Street Neighbors '));
select throws_ok(format($$select public.grant_community_program_stewardship(%L, '10000000-0000-0000-0000-000000000007', 'Someone else')$$, (select v from t_ids where k = 'p')),
  '23505', 'End the current stewardship first', 'one steward at a time');
set local role anon;
select results_eq($$select operated_by, steward_credit, steward_organization_id, steward_since is not null from public.public_community_programs('royal-oak')$$,
  $$values ('ShelterPawtners'::text, 'Oak Street Neighbors'::text, null::uuid, true)$$, 'the public "Run by" credit shows the steward');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.organization_relationships where target_organization_id = (select v from t_ids where k = 'p') and status = 'pending'), 1,
  'the steward reads the program''s pending requests');
select results_eq(format($$select status, changed from public.decide_community_participation(
                    (select id from public.organization_relationships where target_organization_id = %L and status = 'pending'), 'accept')$$, (select v from t_ids where k = 'p')),
  $$values ('active'::text, true)$$, 'the steward accepts a request');
select throws_ok(format($$select * from public.invite_community_participant(%L, '2cb13000-0000-4000-8000-000000000001')$$, (select v from t_ids where k = 't')),
  '42501', null, 'the steward of one program cannot act for another');
update public.organization_memberships set status = 'revoked'
  where organization_id = (select v from t_ids where k = 'p') and user_id = '10000000-0000-0000-0000-000000000005';
select throws_ok(format($$insert into public.organization_memberships(organization_id, user_id, role) values (%L, '10000000-0000-0000-0000-000000000007', 'administrator')$$, (select v from t_ids where k = 'p')),
  '42501', null, 'the steward cannot add program administrators');
set local role postgres;
select is((select status from public.organization_memberships where organization_id = (select v from t_ids where k = 'p') and user_id = '10000000-0000-0000-0000-000000000005'),
  'active', 'the steward cannot remove ShelterPawtners');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(format($$select * from public.end_community_program_stewardship(%L)$$, (select v from t_ids where k = 's1')),
  '42501', null, 'nobody else can end the stewardship');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq(format($$select changed from public.end_community_program_stewardship(%L, 'Moving away')$$, (select v from t_ids where k = 's1')),
  $$values (true)$$, 'the steward ends the stewardship');
select results_eq(format($$select changed from public.end_community_program_stewardship(%L)$$, (select v from t_ids where k = 's1')),
  $$values (false)$$, 'ending again changes nothing');
set local role postgres;
select results_eq($$select user_id, status from public.organization_memberships where organization_id = (select v from t_ids where k = 'p') order by user_id$$,
  $$values ('10000000-0000-0000-0000-000000000001'::uuid, 'revoked'::text), ('10000000-0000-0000-0000-000000000005'::uuid, 'active'::text)$$,
  'the steward loses administrator access; ShelterPawtners stays');
set local role anon;
select is((select steward_credit from public.public_community_programs('royal-oak')), null, 'the credit disappears when stewardship ends');

-- A business steward, ended by ShelterPawtners.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok(format($$select public.grant_community_program_stewardship(%L, '10000000-0000-0000-0000-000000000001', 'Bark Bakery', '2cb13000-0000-4000-8000-000000000002')$$, (select v from t_ids where k = 'p')),
  '22023', null, 'a business steward must run that business');
insert into t_ids values ('s2', public.grant_community_program_stewardship((select v from t_ids where k = 'p'), '10000000-0000-0000-0000-000000000003',
  'CB13 Bark Bakery', '2cb13000-0000-4000-8000-000000000002'));
set local role anon;
select results_eq($$select steward_credit, steward_organization_id, steward_has_public_profile from public.public_community_programs('royal-oak')$$,
  $$values ('CB13 Bark Bakery'::text, '2cb13000-0000-4000-8000-000000000002'::uuid, false)$$, 'a business steward is credited with its organization');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq(format($$select changed from public.end_community_program_stewardship(%L, 'Term ended')$$, (select v from t_ids where k = 's2')),
  $$values (true)$$, 'ShelterPawtners ends a stewardship');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.community_program_stewardships where program_organization_id = (select v from t_ids where k = 'p')), 1,
  'a former steward still reads its own stewardship record');
set local role postgres;
select ok((select count(*) = 4 from private.audit_events where action in ('community_program.steward_grant', 'community_program.steward_end')
           and target_id = (select v from t_ids where k = 'p')), 'stewardship changes are audited');

select * from finish();
rollback;

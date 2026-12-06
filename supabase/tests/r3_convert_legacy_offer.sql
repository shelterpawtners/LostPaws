-- R3 step 1 (#253): a business converts its legacy offer into a structured draft.
-- Synthetic data only; everything is rolled back. Deferred constraints are
-- forced as the signed-in caller before the end (see #369).
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

set local role postgres;
-- Partner B (user 6) owns a business active on both sides.
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d300000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R3 Convert Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d300000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d300000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2d300000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');

-- Legacy offers: L1 live (pet channel, limits, image), L2 never published (rave
-- channel), L3 ended, L4 a public program, L5 live for the side test.
create function pg_temp.legacy(p_offer uuid, p_version uuid, p_channel public.market_channel, p_status public.record_status,
  p_vstatus text, p_classification text, p_ends timestamptz) returns void language plpgsql as $$
begin
  insert into public.offers(id, organization_id, created_by, channel, title, summary, category, classification, status,
                            published_at, image_path, redemption_instructions)
  values (p_offer, '2d300000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', p_channel,
          'Legacy ' || p_vstatus, 'Old summary', 'General', p_classification, p_status,
          case when p_vstatus <> 'draft' then now() - interval '10 days' end,
          '2d300000-0000-4000-8000-000000000001/' || p_offer || '/photo.webp', 'Show the code');
  insert into public.offer_versions(id, offer_id, version_number, title, summary, details, terms, ends_at, status, published_at,
                                    created_by, eligibility_kind, claim_window_days, per_user_limit, per_pet_limit,
                                    availability_limit, redemption_instructions, source_url)
  values (p_version, p_offer, 1, 'Legacy ' || p_vstatus, 'Old summary', 'Old details', 'Old terms', p_ends, p_vstatus,
          case when p_vstatus <> 'draft' then now() - interval '10 days' end, '10000000-0000-0000-0000-000000000006',
          'shelter_pet_enhanced', 14, 3, 2, 100, 'Show the code', 'https://example.invalid/deal');
  insert into public.offer_locations(offer_version_id, applicability) values (p_version, 'all_organization_locations');
  update public.offers set current_version_id = p_version where id = p_offer;
end $$;
select pg_temp.legacy('2a300000-0000-4000-8000-000000000001', '2b300000-0000-4000-8000-000000000001', 'pet', 'active', 'published', 'partner_published', null);
select pg_temp.legacy('2a300000-0000-4000-8000-000000000002', '2b300000-0000-4000-8000-000000000002', 'rave', 'draft', 'draft', 'partner_published', null);
select pg_temp.legacy('2a300000-0000-4000-8000-000000000003', '2b300000-0000-4000-8000-000000000003', 'pet', 'active', 'published', 'partner_published', now() - interval '1 day');
select pg_temp.legacy('2a300000-0000-4000-8000-000000000004', '2b300000-0000-4000-8000-000000000004', 'pet', 'active', 'published', 'public_program', null);
select pg_temp.legacy('2a300000-0000-4000-8000-000000000005', '2b300000-0000-4000-8000-000000000005', 'pet', 'active', 'published', 'partner_published', null);
create temp table t_ids(k text primary key, v uuid, n integer, r integer);
grant all on t_ids to authenticated;

-- A Guardian claimed L1 before the conversion.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids(k, v) select 'claim', claim_id from public.claim_offer('2a300000-0000-4000-8000-000000000001');

-- Privileges and refusals
select ok(not has_function_privilege('anon', 'public.convert_legacy_offer(uuid,text)', 'EXECUTE'), 'anonymous callers cannot convert');
select ok(has_function_privilege('authenticated', 'public.convert_legacy_offer(uuid,text)', 'EXECUTE'), 'signed-in managers can convert');
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000001', 'pets')$$,
  '42501', 'Offer not found or not authorized', 'a Guardian cannot convert a business offer');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000001', 'pets')$$,
  '42501', 'Offer not found or not authorized', 'another business cannot convert it');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.convert_legacy_offer('00000000-0000-4000-8000-000000000000', 'pets')$$,
  '42501', 'Offer not found or not authorized', 'an unknown offer gives the same answer');
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000003', 'pets')$$,
  '23514', 'This offer has ended', 'an ended offer stays as history');
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000004', 'pets')$$,
  '23514', 'Only business offers convert to the structured offer builder', 'a public program does not convert');
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000001', 'shared')$$,
  '22023', 'Market side must be pets or people', 'the side is pets or people');

-- Convert the live offer L1 to Pets.
insert into t_ids(k, v, n, r) select 'l1', offer_version_id, version_number, draft_revision
  from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000001', 'pets');
select results_eq($$select n, r from t_ids where k = 'l1'$$, $$values (2, 0)$$, 'a live offer gets a new draft version');
select throws_ok($$select * from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000001', 'pets')$$,
  '23514', 'This offer already uses the structured offer builder', 'an offer converts once');
select results_eq($$select o.status::text, o.channel::text, b.market_side from public.offers o
  join public.offer_market_sides b on b.offer_id = o.id where o.id = '2a300000-0000-4000-8000-000000000001'$$,
  $$values ('suspended'::text, 'pet'::text, 'pets'::text)$$, 'the offer is bound to Pets and paused until the business publishes');
select results_eq($$select status, published_at is not null from public.offer_versions where id = '2b300000-0000-4000-8000-000000000001'$$,
  $$values ('paused'::text, true)$$, 'the legacy version is kept as paused history');
select results_eq($$select title, summary, details, terms, redemption_instructions, source_url, per_user_limit, per_pet_limit,
    availability_limit, claim_window_days, eligibility_kind from public.offer_versions where id = (select v from t_ids where k = 'l1')$$,
  $$values ('Legacy published'::text, 'Old summary'::text, 'Old details'::text, 'Old terms'::text, 'Show the code'::text,
    'https://example.invalid/deal'::text, 3, 2, 100, 14, 'all_pets'::text)$$, 'the draft copies the text, link and limits');
select results_eq($$select applicability from public.offer_locations where offer_version_id = (select v from t_ids where k = 'l1')$$,
  $$values ('all_organization_locations'::text)$$, 'the draft keeps where the offer applies');
select results_eq($$select ready, issues from public.preview_structured_offer((select v from t_ids where k = 'l1'))$$,
  $$select false, array['benefit_policy_missing']$$,
  'the draft starts with the whole catalog as scope and needs the business to set the benefits');
select throws_ok($$select * from public.claim_offer('2a300000-0000-4000-8000-000000000001')$$,
  'P0001', 'Offer is not claimable', 'the legacy claim no longer accepts it');
select is((select count(*)::integer from public.public_active_offers() where offer_id = '2a300000-0000-4000-8000-000000000001'), 0,
  'the legacy Marketplace no longer lists it');
select is((select count(*)::integer from public.public_structured_offers() where offer_id = '2a300000-0000-4000-8000-000000000001'), 0,
  'it is not listed before the business publishes');
select throws_ok($$select public.revise_partner_offer('2a300000-0000-4000-8000-000000000001', '{"title":"x"}')$$,
  '23514', 'This offer uses the structured offer builder', 'the legacy editor refuses it');

-- The business finishes and publishes through the builder.
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'l1'), 0,
  '{"reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}')$$,
  'the business sets both benefits');
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'l1'), 1)$$, 'and acknowledges the terms');
select lives_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'l1'), 2)$$, 'and publishes');
select results_eq($$select o.status::text, (select status from public.offer_versions where id = '2b300000-0000-4000-8000-000000000001')
  from public.offers o where o.id = '2a300000-0000-4000-8000-000000000001'$$,
  $$values ('active'::text, 'archived'::text)$$, 'the offer is live again and the legacy version is archived');
select results_eq($$select version_number, image_path, standard_benefit->>'percent_bps', per_guardian_limit
  from public.public_structured_offers('2d300000-0000-4000-8000-000000000001')$$,
  $$values (2, '2d300000-0000-4000-8000-000000000001/2a300000-0000-4000-8000-000000000001/photo.webp'::text, '1000'::text, 3)$$,
  'the public list shows it with its image and limits');
select throws_ok($$update public.offer_versions set title = 'changed' where id = '2b300000-0000-4000-8000-000000000001'$$,
  null, null, 'legacy published terms stay frozen');

-- A never-published rave offer keeps its draft; a pet-channel offer can move to People.
insert into t_ids(k, v, n, r) select 'l2', offer_version_id, version_number, draft_revision
  from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000002', 'people');
select results_eq($$select v, n from t_ids where k = 'l2'$$, $$values ('2b300000-0000-4000-8000-000000000002'::uuid, 1)$$,
  'a never-published offer keeps its draft');
insert into t_ids(k, v) select 'l5', offer_version_id from public.convert_legacy_offer('2a300000-0000-4000-8000-000000000005', 'people');
select results_eq($$select o.channel::text, b.market_side from public.offers o join public.offer_market_sides b on b.offer_id = o.id
  where o.id = '2a300000-0000-4000-8000-000000000005'$$, $$values ('rave'::text, 'people'::text)$$,
  'the business chooses the side; the channel follows it');
select is((select count(*)::integer from public.offer_version_scopes where offer_version_id = (select v from t_ids where k = 'l5') and scope_kind = 'all'),
  1, 'the converted draft starts with the whole catalog');

-- Deferred checks run as the caller (#369).
select lives_ok($$set constraints all immediate$$, 'deferred checks pass for the signed-in business');

set local role postgres;
select is((select count(*)::integer from private.audit_events where action = 'structured_offer.convert_legacy'), 3, 'every conversion is audited');
select results_eq($$select offer_id, offer_version_id from public.offer_claims where id = (select v from t_ids where k = 'claim')$$,
  $$values ('2a300000-0000-4000-8000-000000000001'::uuid, '2b300000-0000-4000-8000-000000000001'::uuid)$$,
  'earlier claims keep pointing at the offer and the version they were made on');
select is((select count(*)::integer from public.offer_market_sides where offer_id in
  ('2a300000-0000-4000-8000-000000000003', '2a300000-0000-4000-8000-000000000004')), 0, 'refused offers stay unbound');

select * from finish();
rollback;

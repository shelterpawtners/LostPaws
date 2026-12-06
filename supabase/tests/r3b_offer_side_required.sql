-- R3b (#311): one offer path. The legacy commands, the side table and the
-- legacy channel are gone; every offer carries its own required, immutable side.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- Removed objects (each has a structured replacement, checked below)
select hasnt_function('public', 'create_partner_offer', 'create_partner_offer is removed (create_structured_offer replaces it)');
select hasnt_function('public', 'revise_partner_offer', 'revise_partner_offer is removed (start_structured_offer_revision replaces it)');
select hasnt_function('public', 'set_partner_offer_state', 'set_partner_offer_state is removed (publish_structured_offer and set_structured_offer_status replace it)');
select hasnt_function('public', 'duplicate_partner_offer', 'duplicate_partner_offer is removed');
select hasnt_function('public', 'public_active_offers', 'the legacy list is removed (public_structured_offers replaces it)');
select hasnt_function('public', 'claim_offer', 'claim_offer is removed (claim_structured_offer replaces it)');
select hasnt_function('public', 'convert_legacy_offer', 'conversion is retired: no legacy offer remains (#355 CLAUDE-15)');
select hasnt_function('private', 'r3_convert_legacy_offer_core', 'the private conversion core is retired');
select hasnt_function('private', 'db1a_is_structured_offer', 'every offer is structured, so the structured check is gone');
select hasnt_table('public', 'offer_market_sides', 'the side table is dropped');
select hasnt_column('public', 'offers', 'channel', 'offers.channel is retired');
select hasnt_column('public', 'market_sides', 'legacy_channel', 'market_sides no longer map to a legacy channel');
select hasnt_type('public', 'market_channel', 'the market_channel type, including shared, is retired');
select has_function('public', 'set_partner_offer_image_path', array['uuid','text'], 'set_partner_offer_image_path stays (it serves structured offers)');

-- The side on the offer
select col_not_null('public', 'offers', 'market_side', 'offers.market_side is required');
select fk_ok('public', 'offers', 'market_side', 'public', 'market_sides', 'code', 'the side is a known market side');
select fk_ok('public', 'offer_version_scopes', array['offer_id','organization_id','market_side'],
  'public', 'offers', array['id','organization_id','market_side'], 'scopes point at the offer and its side');
select fk_ok('public', 'offer_version_benefit_policies', array['offer_id','organization_id','market_side'],
  'public', 'offers', array['id','organization_id','market_side'], 'benefit policies point at the offer and its side');
select fk_ok('public', 'offer_claim_evidence_snapshots', array['offer_id','organization_id','market_side'],
  'public', 'offers', array['id','organization_id','market_side'], 'claim evidence points at the offer and its side');
select ok(not has_column_privilege('authenticated', 'public.offers', 'market_side', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.offers', 'INSERT'), 'clients never write the side directly');

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R3b Side Shop', 'active', false),
  ('2d400000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'R3b Other Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2d400000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d400000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2d400000-0000-4000-8000-000000000002', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

-- Every writer: a new offer's business must be active on its side.
select throws_ok($$insert into public.offers(organization_id, created_by, market_side, title, summary, category)
  values ('2d400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'people', 'x', 'y', 'General')$$,
  '23514', 'The organization is not active on this market side', 'a direct insert on an inactive side is refused');
select throws_ok($$insert into public.offers(organization_id, created_by, title, summary, category)
  values ('2d400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'x', 'y', 'General')$$,
  '23502', null, 'an offer without a side is refused');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'o1', offer_id from public.create_structured_offer('2d400000-0000-4000-8000-000000000001', 'pets', '{}',
  '2c400000-0000-4000-8000-000000000001');
select results_eq($$select market_side, client_request_id from public.offers where id = (select v from t_ids where k = 'o1')$$,
  $$values ('pets'::text, '2c400000-0000-4000-8000-000000000001'::uuid)$$, 'create_structured_offer stores the side and request key on the offer');
select results_eq($$select offer_id, changed from public.create_structured_offer('2d400000-0000-4000-8000-000000000001', 'pets', '{}',
  '2c400000-0000-4000-8000-000000000001')$$,
  $$select (select v from t_ids where k = 'o1'), false$$, 'a repeated request returns the same offer');
select throws_ok($$select * from public.create_structured_offer('2d400000-0000-4000-8000-000000000001', 'pets', '{"title":"Other"}',
  '2c400000-0000-4000-8000-000000000001')$$,
  '22023', 'Request id was already used with different details', 'a reused request key with other details is refused');
select lives_ok($$select * from public.create_structured_offer('2d400000-0000-4000-8000-000000000001', 'pets', '{}',
  '2c400000-0000-4000-8000-000000000002')$$, 'a new request key creates a new offer');

-- The side, business and request key never change, for any writer.
set local role postgres;
select throws_ok($$update public.offers set market_side = 'people' where id = (select v from t_ids where k = 'o1')$$,
  '42501', 'An offer''s business, side and request key never change', 'the side never changes');
select throws_ok($$update public.offers set organization_id = '2d400000-0000-4000-8000-000000000002' where id = (select v from t_ids where k = 'o1')$$,
  '42501', 'An offer''s business, side and request key never change', 'the business never changes');
select throws_ok($$update public.offers set client_request_id = null, request_hash = null where id = (select v from t_ids where k = 'o1')$$,
  '42501', 'An offer''s business, side and request key never change', 'the request key never changes');
select is((select count(*)::integer from public.offers where organization_id = '2d400000-0000-4000-8000-000000000001' and market_side = 'pets'), 2,
  'only the two structured offers exist for the business');

select * from finish();
rollback;

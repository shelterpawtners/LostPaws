-- #845 C6: public_city_offer_ids lists only Marketplace offers of businesses
-- with a confirmed address in the city. Synthetic data; rolled back.
-- Actors: 10..06 owner of business A, 10..03 owner of business B and a demo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo, logo_path) values
  ('28450000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'C845 Oak Groomers', 'active', false,
   '28450000-0000-4000-8000-000000000001/logo.png'),
  ('28450000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'C845 Bark Bakery', 'active', false, null),
  ('28450000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'C845 Demo Shop', 'active', true, null);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('28450000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('28450000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('28450000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('28450000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('28450000-0000-4000-8000-000000000002', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.organization_locations(organization_id, location_type, city, state_province, postal_code, is_primary, created_by) values
  ('28450000-0000-4000-8000-000000000001', 'physical', 'Royal Oak', 'MI', '48067', true, '10000000-0000-0000-0000-000000000006');
insert into public.organization_partner_profiles(organization_id, public_description, business_model, publication_status) values
  ('28450000-0000-4000-8000-000000000001', 'Grooming in Royal Oak.', 'online', 'published');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

-- One live offer each for A and B.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'va', offer_version_id from public.create_structured_offer('28450000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Royal Oak bath","summary":"Bath","terms":"One per visit.","redemption_instructions":"Show the code","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'va'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'va')));
select public.publish_structured_offer((select v from t_ids where k = 'va'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'va')));
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids select 'vb', offer_version_id from public.create_structured_offer('28450000-0000-4000-8000-000000000002', 'pets',
  '{"title":"Bakery treat","summary":"Treat","terms":"One per visit.","redemption_instructions":"Show the code","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'vb'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'vb')));
select public.publish_structured_offer((select v from t_ids where k = 'vb'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'vb')));


set local role anon;
select is((select count(*)::int from public.public_city_offer_ids('Royal Oak', 'MI')), 0,
  'an unconfirmed address places no business in the city');

set local role postgres;
update public.organization_locations set address_confirmed_at = now()
  where organization_id = '28450000-0000-4000-8000-000000000001';

set local role anon;
select results_eq(
  $$select offer_id from public.public_city_offer_ids('Royal Oak', 'MI')$$,
  $$select offer_id from public.public_structured_offers('28450000-0000-4000-8000-000000000001')$$,
  'a confirmed address lists that business''s live offer and no other');
select is((select count(*)::int from public.public_city_offer_ids(' royal oak ', 'mi')), 1,
  'city and state match without regard to case or spaces');
select is((select count(*)::int from public.public_city_offer_ids('Royal Oak', 'OH')), 0,
  'the same city name in another state does not match');
select is((select count(*)::int from public.public_city_offer_ids(null, null)), 0,
  'no city lists nothing');

set local role postgres;
update public.organizations set is_demo = true where id = '28450000-0000-4000-8000-000000000001';
set local role anon;
select is((select count(*)::int from public.public_city_offer_ids('Royal Oak', 'MI')), 0,
  'a demo business is never listed');
select function_returns('public', 'public_city_offer_ids', array['text', 'text'], 'setof uuid',
  'the read returns offer ids and nothing else');

select * from finish();
rollback;

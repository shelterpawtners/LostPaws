-- R5 C2 (#442): the business logo reaches anonymous visitors only through the
-- curated public read paths, and only as a path the upload flow could write.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- The guard: own folder, plain file name, raster image.
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', '2c200000-0000-4000-8000-000000000001/logo-1733.png'),
  '2c200000-0000-4000-8000-000000000001/logo-1733.png', 'an uploaded PNG in the business folder is public');
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', '2c200000-0000-4000-8000-000000000001/logo-1733.JPEG'),
  '2c200000-0000-4000-8000-000000000001/logo-1733.JPEG', 'extensions match without case');
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', '2c200000-0000-4000-8000-000000000002/logo.png'),
  null, 'another business''s folder is refused');
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', '2c200000-0000-4000-8000-000000000001/../x/logo.png'),
  null, 'path traversal is refused');
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', '2c200000-0000-4000-8000-000000000001/logo.svg'),
  null, 'SVG is refused (the editor uploads raster images only)');
select is(private.public_business_logo_path('2c200000-0000-4000-8000-000000000001', null), null, 'no logo reads as null');

-- Privileges: the helper is private; the three public reads stay anon-callable.
select ok(not has_function_privilege('anon', 'private.public_business_logo_path(uuid,text)', 'execute'),
  'anon cannot call the logo guard directly');
select ok(not has_table_privilege('anon', 'public.organizations', 'select'),
  'anon still cannot read organizations (logo_path included)');
select ok(has_function_privilege('anon', 'public.public_partner_directory(text,text,text,text,text)', 'execute')
  and has_function_privilege('authenticated', 'public.public_partner_directory(text,text,text,text,text)', 'execute'),
  'the directory stays callable by anon and authenticated');
select ok(has_function_privilege('anon', 'public.public_partner_profile_details(uuid)', 'execute'),
  'profile details stay callable by anon');
select ok(has_function_privilege('anon', 'public.public_structured_offers(uuid,text,uuid,uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.public_structured_offers(uuid,text,uuid,uuid)', 'execute'),
  'the offer list stays callable by anon and authenticated');

-- Fixture: one published business with a logo and a live offer; one with a bad path.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo, logo_path) values
  ('2c200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'C2 Logo Shop', 'active', false,
   '2c200000-0000-4000-8000-000000000001/logo-1733.png'),
  ('2c200000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'C2 Odd Path Shop', 'active', false,
   '2c200000-0000-4000-8000-000000000002/logo.svg');
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2c200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_partner_profiles(organization_id, public_description, business_model, publication_status) values
  ('2c200000-0000-4000-8000-000000000001', 'Logo test profile.', 'online', 'published'),
  ('2c200000-0000-4000-8000-000000000002', 'Odd path profile.', 'online', 'published');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2c200000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'a', offer_version_id
from public.create_structured_offer('2c200000-0000-4000-8000-000000000001', 'pets', jsonb_build_object(
  'title', 'Logo offer', 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'Ask', 'open_ended', true,
  'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
  'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                 'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))));
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'a'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'a')));
select is((select p.version_status from public.publish_structured_offer((select v from t_ids where k = 'a'),
  (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'a'))) p),
  'published', 'the fixture offer publishes');

-- What an anonymous visitor reads.
set local role anon;
select is((select logo_path from public.public_partner_directory() where organization_id = '2c200000-0000-4000-8000-000000000001'),
  '2c200000-0000-4000-8000-000000000001/logo-1733.png', 'the directory returns the business logo');
select is((select logo_path from public.public_partner_directory() where organization_id = '2c200000-0000-4000-8000-000000000002'),
  null, 'the directory hides a path the upload flow could not have written');
select is(public.public_partner_profile_details('2c200000-0000-4000-8000-000000000001')->>'logo_path',
  '2c200000-0000-4000-8000-000000000001/logo-1733.png', 'the business page returns the logo');
select results_eq($$select title, business_logo_path from public.public_structured_offers('2c200000-0000-4000-8000-000000000001')$$,
  $$values ('Logo offer'::text, '2c200000-0000-4000-8000-000000000001/logo-1733.png'::text)$$,
  'offers carry their business logo');
select is((select count(*)::integer from public.public_structured_offers() where business_logo_path is not null
  and business_logo_path not like organization_id::text || '/%'), 0, 'no offer exposes a logo outside its own business folder');

select * from finish();
rollback;

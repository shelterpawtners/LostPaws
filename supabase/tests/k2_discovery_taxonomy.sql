-- K2 experimental candidate (#253): B09 / LC-4 side-aware discovery taxonomy.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

set local role postgres;

-- Existing taxonomy is preserved and unscoped
select is((select count(*)::integer from public.partner_categories where market_side is not null), 0,
  'every existing category stays unscoped');
select is((select count(*)::integer from public.partner_categories
  where code in ('pet_services','health','products','insurance','photography','transportation','events','community_business','other',
                 'grooming','training','walking','sitting','boarding','daycare','veterinary','pharmacy','rehabilitation','wellness',
                 'food','supplies','medication','technology') and replaced_by_id is null), 23,
  'existing category codes are unchanged');
select is((select count(*)::integer from public.organization_categories where market_side is not null), 0,
  'existing organization category rows stay unscoped');

-- Synthetic side-scoped taxonomy
insert into public.partner_categories(id, code, label, sort_order, market_side) values
  ('2c000000-0000-4000-8000-000000000101', 'k2_people_core', 'K2 People core', 950, 'people'),
  ('2c000000-0000-4000-8000-000000000103', 'k2_people_core_two', 'K2 People core two', 952, 'people'),
  ('2c000000-0000-4000-8000-000000000104', 'k2_pets_core', 'K2 Pets core', 953, 'pets');
insert into public.partner_categories(id, parent_id, code, label, sort_order, market_side) values
  ('2c000000-0000-4000-8000-000000000102', '2c000000-0000-4000-8000-000000000101', 'k2_people_child', 'K2 People child', 951, 'people');

select throws_ok($$update public.partner_categories set code = 'grooming_renamed' where code = 'grooming'$$,
  '42501', null, 'category codes cannot be renamed');
select lives_ok($$update public.partner_categories set label = 'Grooming' where code = 'grooming'$$,
  'labels can still be maintained');
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'k2_people_core'$$,
  '42501', null, 'a category side cannot change once set');
select throws_ok($$insert into public.partner_categories(parent_id, code, label, market_side)
  values ('2c000000-0000-4000-8000-000000000101', 'k2_bad_child', 'Bad child', 'pets')$$,
  '23514', null, 'a child category must use its parent side');
select throws_ok($$update public.partner_categories set is_active = false, replaced_by_id = '2c000000-0000-4000-8000-000000000104'
  where code = 'k2_people_core_two'$$,
  '23514', null, 'a replacement must be on the same side');
select throws_ok($$update public.partner_categories set replaced_by_id = '2c000000-0000-4000-8000-000000000101'
  where code = 'k2_people_core_two'$$,
  '23514', null, 'only a retired category can name a replacement');
select lives_ok($$update public.partner_categories set is_active = false, replaced_by_id = '2c000000-0000-4000-8000-000000000101'
  where code = 'k2_people_core_two'$$,
  'a retired category maps to its same-side replacement');

-- Assignments follow side participation
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');

-- R1 cutover (20261205170000): clients can no longer write organization_categories
-- directly; save_partner_profile is their only writer. The side guard and RLS still
-- protect every writer, so this rolled-back transaction grants the legacy client
-- privileges back to keep exercising them.
grant insert, update, delete on public.organization_categories to anon, authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000101', true, '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a people category needs an active people side');
select results_eq(
  $$select changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'people', 'activate')$$,
  $$values (true)$$, 'owner activates the people side');
select lives_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by, market_side)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000101', true, '10000000-0000-0000-0000-000000000003', 'pets')$$,
  'an owner assigns a primary people category');
select is((select market_side from public.organization_categories
  where organization_id = '20000000-0000-0000-0000-000000000001' and category_id = '2c000000-0000-4000-8000-000000000101'),
  'people', 'the assignment side is copied from the category, not from the client');
select throws_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000102', true, '10000000-0000-0000-0000-000000000003')$$,
  '23505', null, 'one primary category per side');
select lives_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000104', true, '10000000-0000-0000-0000-000000000003')$$,
  'a separate primary category on the other side');
select throws_ok($$insert into public.organization_categories(organization_id, category_id, assigned_by)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000103', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a retired side-scoped category cannot be newly assigned');
select lives_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by, market_side)
  select '20000000-0000-0000-0000-000000000001', id, true, '10000000-0000-0000-0000-000000000003', 'people'
  from public.partner_categories where code = 'grooming'$$,
  'legacy unscoped categories keep today''s behavior');
select is((select oc.market_side from public.organization_categories oc join public.partner_categories c on c.id = oc.category_id
  where oc.organization_id = '20000000-0000-0000-0000-000000000001' and c.code = 'grooming'), null::text,
  'a legacy assignment cannot be given a side by the client');
select lives_ok($$insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
  select '20000000-0000-0000-0000-000000000001', id, true, '10000000-0000-0000-0000-000000000003'
  from public.partner_categories where code = 'walking'$$,
  'the legacy multiple-primary behavior is preserved, not newly constrained');
select lives_ok($$update public.organization_categories set market_side = 'pets'
  where organization_id = '20000000-0000-0000-0000-000000000001' and category_id = '2c000000-0000-4000-8000-000000000101'$$,
  'a client update naming another side is accepted but ignored');
select is((select market_side from public.organization_categories
  where organization_id = '20000000-0000-0000-0000-000000000001' and category_id = '2c000000-0000-4000-8000-000000000101'),
  'people', 'the assignment side still comes from the category');

-- No cross-tenant oracle: rejected writes give the RLS error whatever the target side state is
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$insert into public.organization_categories(organization_id, category_id, assigned_by)
  values ('20000000-0000-0000-0000-000000000001', '2c000000-0000-4000-8000-000000000101', '10000000-0000-0000-0000-000000000006')$$,
  '42501', 'new row violates row-level security policy for table "organization_categories"', 'another tenant gets the RLS error when the target side is active');
select throws_ok($$insert into public.organization_categories(organization_id, category_id, assigned_by)
  values ('20000000-0000-0000-0000-000000000004', '2c000000-0000-4000-8000-000000000101', '10000000-0000-0000-0000-000000000006')$$,
  '42501', 'new row violates row-level security policy for table "organization_categories"', 'and the same RLS error when the target side is not active');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$insert into public.organization_categories(organization_id, category_id)
  values ('20000000-0000-0000-0000-000000000004', '2c000000-0000-4000-8000-000000000101')$$,
  '42501', 'new row violates row-level security policy for table "organization_categories"', 'a signed-in role without a user gets the RLS error too');
set local role anon;
select throws_ok($$insert into public.organization_categories(organization_id, category_id)
  values ('20000000-0000-0000-0000-000000000004', '2c000000-0000-4000-8000-000000000101')$$,
  '42501', 'new row violates row-level security policy for table "organization_categories"', 'anon gets the RLS error before any side lookup');

set local role postgres;
insert into public.partner_categories(id, code, label, sort_order) values
  ('2c000000-0000-4000-8000-000000000105', 'k2_unscoped_probe', 'K2 Unscoped probe', 954);
insert into public.catalog_items(organization_id, market_side, display_name, taxonomy_category_id, created_by, updated_by)
  values ('20000000-0000-0000-0000-000000000001', 'people', 'People item on unscoped category', '2c000000-0000-4000-8000-000000000105',
          '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'k2_unscoped_probe'$$,
  '23514', 'Catalog records on another side map to this category', 'a category cannot gain a side while catalog items on another side map to it');
insert into public.partner_categories(id, code, label, sort_order) values
  ('2c000000-0000-4000-8000-000000000106', 'k2_unscoped_group_probe', 'K2 Unscoped group probe', 955),
  ('2c000000-0000-4000-8000-000000000107', 'k2_unscoped_replacement', 'K2 Unscoped replacement', 956);
insert into public.catalog_item_groups(organization_id, market_side, name, taxonomy_category_id, created_by, updated_by)
  values ('20000000-0000-0000-0000-000000000001', 'people', 'People group on unscoped category', '2c000000-0000-4000-8000-000000000106',
          '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'k2_unscoped_group_probe'$$,
  '23514', 'Catalog records on another side map to this category', 'and while catalog groups on another side map to it');
insert into public.partner_categories(id, code, label, sort_order, is_active, replaced_by_id) values
  ('2c000000-0000-4000-8000-000000000108', 'k2_unscoped_retired', 'K2 Unscoped retired', 957, false, '2c000000-0000-4000-8000-000000000107');
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'k2_unscoped_replacement'$$,
  '23514', 'Categories replaced by this one must share its side', 'a replacement category cannot gain a side its replaced categories lack');
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'k2_unscoped_retired'$$,
  '23514', 'A replacement category must use the same side', 'a retired category cannot gain a side its replacement lacks');

-- service_role keeps today's write access to assignments, with the same side rules
set local role service_role;
select lives_ok($$insert into public.organization_categories(organization_id, category_id)
  select '20000000-0000-0000-0000-000000000003', id from public.partner_categories where code = 'boarding'$$,
  'service_role can still write a legacy assignment');
select throws_ok($$insert into public.organization_categories(organization_id, category_id)
  values ('20000000-0000-0000-0000-000000000003', '2c000000-0000-4000-8000-000000000101')$$,
  '23514', 'The organization is not active on this category side', 'service_role writes follow the side rules');
set local role postgres;
select throws_ok($$update public.partner_categories set market_side = 'pets' where code = 'grooming'$$,
  '42501', null, 'an assigned legacy category cannot gain a side outside a reviewed migration');
select ok(private.k2_category_fits_side('2c000000-0000-4000-8000-000000000101', 'people')
  and private.k2_category_fits_side((select id from public.partner_categories where code = 'grooming'), 'pets')
  and not private.k2_category_fits_side('2c000000-0000-4000-8000-000000000101', 'pets'),
  'catalog mapping accepts same-side or unscoped active categories only');

set local role anon;
select ok((select count(*) from public.partner_categories where code = 'grooming') = 1, 'anonymous category reads still work');
select * from finish();
rollback;

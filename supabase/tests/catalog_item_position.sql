-- Persisted catalog item order (#253, #355 CODEX-1).
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Order Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d500000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'g', group_id from public.create_catalog_item_group('2d500000-0000-4000-8000-000000000001', 'pets', 'Grooming');
insert into t_ids select 'bath', item_id from public.create_catalog_item('2d500000-0000-4000-8000-000000000001', 'pets', 'Bath', 'service', (select v from t_ids where k = 'g'));
insert into t_ids select 'trim', item_id from public.create_catalog_item('2d500000-0000-4000-8000-000000000001', 'pets', 'Trim', 'service', (select v from t_ids where k = 'g'));
insert into t_ids select 'nails', item_id from public.create_catalog_item('2d500000-0000-4000-8000-000000000001', 'pets', 'Nails', 'service', (select v from t_ids where k = 'g'));
insert into t_ids select 'toy', item_id from public.create_catalog_item('2d500000-0000-4000-8000-000000000001', 'pets', 'Toy', 'product');
insert into t_ids select 'ball', item_id from public.create_catalog_item('2d500000-0000-4000-8000-000000000001', 'pets', 'Ball', 'product');

-- Privileges
select ok(not has_function_privilege('anon', 'public.reorder_catalog_items(uuid,text,uuid,uuid[])', 'EXECUTE'), 'anonymous callers cannot reorder');
select ok(has_function_privilege('authenticated', 'public.reorder_catalog_items(uuid,text,uuid,uuid[])', 'EXECUTE'), 'signed-in managers can reorder');
select ok(not has_column_privilege('authenticated', 'public.catalog_items', 'sort_order', 'UPDATE'), 'clients cannot write the position directly');

-- New items go to the end of their own list.
select results_eq($$select i.display_name, i.sort_order from public.catalog_items i
  where i.organization_id = '2d500000-0000-4000-8000-000000000001' and i.item_group_id = (select v from t_ids where k = 'g')
  order by i.sort_order$$,
  $$values ('Bath'::text, 0), ('Trim'::text, 1), ('Nails'::text, 2)$$, 'new items join the end of their group');
select results_eq($$select i.display_name, i.sort_order from public.catalog_items i
  where i.organization_id = '2d500000-0000-4000-8000-000000000001' and i.item_group_id is null order by i.sort_order$$,
  $$values ('Toy'::text, 0), ('Ball'::text, 1)$$, 'ungrouped items have their own list');

-- Reorder a group.
select results_eq($$select item_id, sort_order from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets',
    (select v from t_ids where k = 'g'),
    array[(select v from t_ids where k = 'nails'), (select v from t_ids where k = 'bath'), (select v from t_ids where k = 'trim')])$$,
  $$values ((select v from t_ids where k = 'nails'), 0), ((select v from t_ids where k = 'bath'), 1), ((select v from t_ids where k = 'trim'), 2)$$,
  'the business sets the order of a group');
select is((select revision from public.catalog_items where id = (select v from t_ids where k = 'nails')), 1,
  'reordering does not create a new item revision');
select is((select count(*)::integer from public.catalog_item_revisions where item_id = (select v from t_ids where k = 'nails')), 1,
  'and adds no revision history');
select lives_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets', null,
    array[(select v from t_ids where k = 'ball'), (select v from t_ids where k = 'toy')])$$, 'the ungrouped list reorders too');

-- Stale or malformed lists are refused.
select throws_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets',
    (select v from t_ids where k = 'g'), array[(select v from t_ids where k = 'bath'), (select v from t_ids where k = 'trim')])$$,
  '40001', 'The list changed since it was read; reload it and try again', 'a list missing an item is refused');
select throws_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets',
    (select v from t_ids where k = 'g'), array[(select v from t_ids where k = 'bath'), (select v from t_ids where k = 'trim'),
      (select v from t_ids where k = 'nails'), (select v from t_ids where k = 'toy')])$$,
  '40001', 'The list changed since it was read; reload it and try again', 'an item from another list is refused');
select throws_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets',
    (select v from t_ids where k = 'g'), array[(select v from t_ids where k = 'bath'), (select v from t_ids where k = 'bath')])$$,
  '22023', 'Each item appears once', 'duplicates are refused');
select throws_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'people', null, '{}')$$,
  '42501', 'Organization not found or not authorized', 'nothing is revealed about a side the business is not on') ;

-- Retired items keep their place after the live ones; moves join the end.
select lives_ok($$select * from public.set_catalog_item_status((select v from t_ids where k = 'bath'), 'retire')$$, 'an item is retired');
select results_eq($$select item_id, sort_order from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets',
    (select v from t_ids where k = 'g'), array[(select v from t_ids where k = 'trim'), (select v from t_ids where k = 'nails')])$$,
  $$values ((select v from t_ids where k = 'trim'), 0), ((select v from t_ids where k = 'nails'), 1), ((select v from t_ids where k = 'bath'), 2)$$,
  'a reorder lists live items; retired items follow them');
select lives_ok($$select * from public.update_catalog_item((select v from t_ids where k = 'toy'), 1, 'Toy', 'product', (select v from t_ids where k = 'g'), null)$$,
  'an item moves into the group');
select is((select sort_order from public.catalog_items where id = (select v from t_ids where k = 'toy')), 3, 'a moved item joins the end of its new list');

-- Other businesses
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.reorder_catalog_items('2d500000-0000-4000-8000-000000000001', 'pets', null, '{}')$$,
  '42501', 'Organization not found or not authorized', 'another business cannot reorder');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select lives_ok($$set constraints all immediate$$, 'deferred checks pass for the signed-in business');

set local role postgres;
select is((select count(*)::integer from private.audit_events where action = 'catalog_item.reorder'), 3, 'every reorder is audited');

select * from finish();
rollback;

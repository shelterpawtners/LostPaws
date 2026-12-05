-- K2 experimental candidate (#253): I01 / I02 / LC-5 business-owned catalog.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(74);

set local role postgres;

insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'publisher', 'active'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'member', 'active');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'K2 Synthetic Live Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
-- Side participation fixtures (the side RPC is covered in k2_market_sides.sql).
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2b000000-0000-4000-8000-000000000011', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.partner_categories(id, code, label, sort_order, is_active, market_side) values
  ('2c000000-0000-4000-8000-000000000001', 'k2_pets_discovery', 'K2 Pets discovery', 900, true, 'pets'),
  ('2c000000-0000-4000-8000-000000000002', 'k2_people_discovery', 'K2 People discovery', 901, true, 'people'),
  ('2c000000-0000-4000-8000-000000000003', 'k2_pets_retired', 'K2 Pets retired', 902, false, 'pets'),
  ('2c000000-0000-4000-8000-000000000004', 'k2_pets_soon_retired', 'K2 Pets soon retired', 903, true, 'pets');

-- Privilege envelope and separation from the first-party Store
select ok(not has_table_privilege('anon', 'public.catalog_items', 'SELECT'), 'anon cannot read catalog items');
select ok(not has_table_privilege('anon', 'public.catalog_item_groups', 'SELECT'), 'anon cannot read catalog groups');
select ok(not has_table_privilege('authenticated', 'public.catalog_items', 'INSERT,UPDATE,DELETE,TRUNCATE'), 'catalog items are RPC-write only');
select ok(not has_table_privilege('authenticated', 'public.catalog_item_groups', 'INSERT,UPDATE,DELETE,TRUNCATE'), 'catalog groups are RPC-write only');
select ok(not has_table_privilege('authenticated', 'public.catalog_item_revisions', 'INSERT,UPDATE,DELETE,TRUNCATE'), 'item history is not client-writable');
select is((select count(*)::integer from pg_constraint c
  where c.contype = 'f' and c.confrelid = 'public.store_products'::regclass
    and c.conrelid in ('public.catalog_items'::regclass, 'public.catalog_item_groups'::regclass)), 0,
  'the vendor catalog has no link to first-party Store products');

-- Groups: create, duplicate names, request replay
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(
  $$select group_revision, changed from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', ' Grooming ')$$,
  $$values (1, true)$$, 'owner creates a business-owned group (name trimmed)');
select throws_ok($$select * from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'GROOMING')$$,
  '23505', null, 'active group names are unique per organization and side, ignoring case');
select results_eq(
  $$select changed from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'people', 'Grooming')$$,
  $$values (true)$$, 'the same name may exist on the other side');
select results_eq(
  $$select changed from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'Treats', null, 5, '2d000000-0000-4000-8000-000000000001')$$,
  $$values (true)$$, 'a group created with a request id');
select results_eq(
  $$select g.group_id = (select id from public.catalog_item_groups where name = 'Treats'), g.changed
    from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'Treats', null, 5, '2d000000-0000-4000-8000-000000000001') g$$,
  $$values (true, false)$$, 'an exact duplicate request returns the same group without a change');
select throws_ok($$select * from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'Snacks', null, 5, '2d000000-0000-4000-8000-000000000001')$$,
  '22023', null, 'reusing a request id with different details is rejected');
select throws_ok($$select * from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'Wrong side', '2c000000-0000-4000-8000-000000000002')$$,
  '23514', null, 'a group cannot map to a discovery category on the other side');

-- Items: roles, tenants, sides
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq(
  $$select item_revision, item_status, changed from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Full groom', 'service',
      (select id from public.catalog_item_groups where name = 'Grooming' and market_side = 'pets'), '2c000000-0000-4000-8000-000000000001')$$,
  $$values (1, 'active'::text, true)$$, 'a publisher adds an active item to a group with a same-side discovery category');
select results_eq(
  $$select item_status from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Nail trim', 'service', null, null, 'draft')$$,
  $$values ('draft'::text)$$, 'a publisher adds a draft item without a group');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Bad', 'service', null, null, 'retired')$$,
  '22023', null, 'a new item cannot start retired');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Member item')$$,
  '42501', null, 'a member cannot create items');
select is((select count(*)::integer from public.catalog_items where organization_id = '20000000-0000-0000-0000-000000000001'), 2,
  'a member can read its organization''s items');
select throws_ok($$select * from public.set_catalog_item_status((select id from public.catalog_items where display_name = 'Full groom'), 'retire')$$,
  '42501', null, 'a member cannot retire items');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.catalog_items where organization_id = '20000000-0000-0000-0000-000000000001'), 0,
  'another organization cannot read the items');
select is((select count(*)::integer from public.catalog_item_revisions where organization_id = '20000000-0000-0000-0000-000000000001'), 0,
  'another organization cannot read the item history');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Intruder')$$,
  '42501', null, 'another organization''s owner cannot create items there');
select throws_ok($$select * from public.set_catalog_item_status('2e000000-0000-4000-8000-00000000ffff', 'retire')$$,
  '42501', null, 'unknown item ids get the same answer as unauthorized ones');

-- Fixture ids that other tenants cannot read are captured as the database owner.
set local role postgres;
create temporary table k2_ids on commit drop as
  select 'groom_group'::text as name, id from public.catalog_item_groups where name = 'Grooming' and market_side = 'pets'
  union all select 'people_group', id from public.catalog_item_groups where name = 'Grooming' and market_side = 'people'
  union all select 'full_groom', id from public.catalog_items where display_name = 'Full groom'
  union all select 'nail_trim', id from public.catalog_items where display_name = 'Nail trim';
grant select on k2_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000003', 'pets', 'Borrowed group', 'service',
    (select id from k2_ids where name = 'groom_group'))$$,
  '23503', 'Catalog group not found for this organization and side', 'an item cannot use another organization''s group, and learns nothing about it');
select throws_ok($$select * from public.set_catalog_item_status((select id from k2_ids where name = 'full_groom'), 'retire')$$,
  '42501', null, 'another organization cannot retire the item');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000003', 'pets', 'Unknown group', 'service',
    '2e000000-0000-4000-8000-00000000eeee')$$,
  '23503', 'Catalog group not found for this organization and side', 'an unknown group id gets the same answer as another tenant''s group');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000003', 'people', 'No people side')$$,
  '23514', null, 'an item needs active participation on its side');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'people', 'Cross side', 'service',
    (select id from k2_ids where name = 'groom_group'))$$,
  '23503', null, 'a people item cannot join a pets group (composite key)');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Wrong category', 'service',
    null, '2c000000-0000-4000-8000-000000000002')$$,
  '23514', null, 'an item cannot map to a discovery category on the other side');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Retired category', 'service',
    null, '2c000000-0000-4000-8000-000000000003')$$,
  '23514', null, 'an item cannot map to a retired discovery category');

-- Inactive side blocks new and newly active items, but retirement still works
set local role postgres;
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000003'
  where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'people';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'people', 'Paused side item')$$,
  '23514', null, 'a paused side does not accept new items (FK alone is not enough)');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'people', 'Paused side draft', 'service', null, null, 'draft')$$,
  '23514', null, 'a paused side does not accept new drafts');
select throws_ok($$select * from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'people', 'Paused side group')$$,
  '23514', null, 'a paused side does not accept new groups');
select results_eq(
  $$select group_status, changed from public.set_catalog_item_group_status((select id from k2_ids where name = 'people_group'), 'retire')$$,
  $$values ('retired'::text, true)$$, 'a group on a paused side can still be retired');
select throws_ok($$select * from public.set_catalog_item_group_status((select id from k2_ids where name = 'people_group'), 'restore')$$,
  '23514', null, 'a group cannot be restored while its side is paused');

-- Lifecycle: retire keeps identity; restore returns to draft; history is immutable
select results_eq(
  $$select item_status, item_revision, changed from public.set_catalog_item_status((select id from k2_ids where name = 'full_groom'), 'retire', 'Discontinued')$$,
  $$values ('retired'::text, 2, true)$$, 'retiring an item bumps its revision');
select results_eq(
  $$select item_status, changed from public.set_catalog_item_status((select id from k2_ids where name = 'full_groom'), 'retire')$$,
  $$values ('retired'::text, false)$$, 'retiring twice is a no-op');
select throws_ok($$select * from public.update_catalog_item((select id from k2_ids where name = 'full_groom'), 2, 'Renamed while retired', 'service', (select id from k2_ids where name = 'groom_group'), '2c000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'a retired item cannot be edited');
select results_eq(
  $$select item_status, item_revision from public.set_catalog_item_status((select id from k2_ids where name = 'full_groom'), 'restore')$$,
  $$values ('draft'::text, 3)$$, 'restore returns the item to draft, never straight to active');
select results_eq(
  $$select item_status, item_revision from public.set_catalog_item_status((select id from k2_ids where name = 'full_groom'), 'activate')$$,
  $$values ('active'::text, 4)$$, 'an explicit activation is needed to re-enter use');
select throws_ok($$select * from public.update_catalog_item((select id from k2_ids where name = 'full_groom'), 4, 'Full groom', 'product', (select id from k2_ids where name = 'groom_group'), '2c000000-0000-4000-8000-000000000001')$$,
  '23514', null, 'an active item cannot change kind');
select throws_ok($$select * from public.update_catalog_item((select id from k2_ids where name = 'full_groom'), null, 'Full groom', 'service', (select id from k2_ids where name = 'groom_group'), '2c000000-0000-4000-8000-000000000001')$$,
  '22023', null, 'an update without the expected revision is refused');
select ok(not exists (select 1 from pg_proc p where p.proname in ('update_catalog_item','update_catalog_item_group') and p.pronargdefaults > 0),
  'update RPCs have no defaults, so a caller cannot leave out a field and silently clear it');
select results_eq(
  $$select item_revision, changed from public.update_catalog_item((select id from k2_ids where name = 'nail_trim'), 1, 'Nail trim and file', 'product', null, null)$$,
  $$values (2, true)$$, 'a draft item can change name and kind with the expected revision');
select throws_ok($$select * from public.update_catalog_item((select id from k2_ids where name = 'nail_trim'), 1, 'Stale edit', 'product', null, null)$$,
  '40001', null, 'a stale expected revision is rejected');
select results_eq(
  $$select item_revision, changed from public.update_catalog_item((select id from k2_ids where name = 'nail_trim'), 2, 'Nail trim and file', 'product', null, null)$$,
  $$values (2, false)$$, 'an unchanged save writes no revision');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'update_catalog_item'
    and exists (select 1 from unnest(p.proargnames) a where a in ('p_market_side','p_organization_id'))), 0,
  'the update RPC takes no tenant or side, so an item cannot be moved by it');

set local role postgres;
select results_eq(
  $$select revision, status, changed_by::text from public.catalog_item_revisions
    where item_id = (select id from k2_ids where name = 'full_groom') order by revision$$,
  $$values (1, 'active'::text, '10000000-0000-0000-0000-000000000001'::text), (2, 'retired', '10000000-0000-0000-0000-000000000003'),
           (3, 'draft', '10000000-0000-0000-0000-000000000003'), (4, 'active', '10000000-0000-0000-0000-000000000003')$$,
  'every item revision is recorded with its actor');
select ok((select retired_at is null and retired_by is null from public.catalog_items where id = (select id from k2_ids where name = 'full_groom')),
  'restore clears retirement fields; history keeps them');
select throws_ok($$update public.catalog_item_revisions set display_name = 'rewritten' where item_id = (select id from k2_ids where name = 'full_groom')$$,
  'P0001', 'Record is append-only', 'item history cannot be rewritten');
select throws_ok($$delete from public.catalog_items where id = (select id from k2_ids where name = 'full_groom')$$,
  'P0001', 'Record is append-only', 'items are never deleted, even by the database owner');
select throws_ok($$delete from public.catalog_item_groups where id = (select id from k2_ids where name = 'groom_group')$$,
  'P0001', 'Record is append-only', 'groups are never deleted');
insert into public.catalog_items(id, organization_id, market_side, display_name, created_by, updated_by)
  values ('2e000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'Direct path',
          '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
  where id = '2e000000-0000-4000-8000-000000000001';
select throws_ok($$update public.catalog_items set status = 'active' where id = '2e000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'even a direct writer cannot move retired straight to active');
select throws_ok($$update public.catalog_items set organization_id = '20000000-0000-0000-0000-000000000003' where id = (select id from k2_ids where name = 'full_groom')$$,
  '42501', null, 'an item cannot move to another tenant');
update public.catalog_items set is_demo = false, display_name = 'Full groom deluxe' where id = (select id from k2_ids where name = 'full_groom');
select ok((select bool_and(is_demo) from public.catalog_items where organization_id = '20000000-0000-0000-0000-000000000001'),
  'items of a demo organization are demo, and a writer cannot clear it');

-- Group retirement: counts active members, refuses new members, keeps them listed
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(
  $$select group_status, changed, active_item_count from public.set_catalog_item_group_status((select id from k2_ids where name = 'groom_group'), 'retire')$$,
  $$values ('retired'::text, true, 1)$$, 'retiring a group reports its active items');
select throws_ok($$select * from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Late addition', 'service',
    (select id from k2_ids where name = 'groom_group'))$$,
  '23514', null, 'a retired group accepts no new items');
select throws_ok($$select * from public.update_catalog_item((select id from k2_ids where name = 'nail_trim'), 2, 'Nail trim and file', 'product', (select id from k2_ids where name = 'groom_group'), null)$$,
  '23514', null, 'an item cannot move into a retired group');
select throws_ok($$select * from public.update_catalog_item_group((select id from k2_ids where name = 'groom_group'), 2, 'Renamed retired', null, 0)$$,
  '23514', null, 'a retired group cannot be renamed');
select is((select item_group_id from public.catalog_items where id = (select id from k2_ids where name = 'full_groom')),
  (select id from k2_ids where name = 'groom_group'), 'retiring a group does not move or widen its items');

-- Live (non-demo) organization and platform admin
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq(
  $$select item_status, changed from public.create_catalog_item('2b000000-0000-4000-8000-000000000011', 'pets', 'Admin-entered item')$$,
  $$values ('active'::text, true)$$, 'a platform admin can add an item');
set local role postgres;
select ok((select not is_demo from public.catalog_items where display_name = 'Admin-entered item'), 'items of a live organization are not demo');
update public.organizations set is_demo = true where id = '2b000000-0000-4000-8000-000000000011';
update public.catalog_items set display_name = 'Admin-entered item 2' where display_name = 'Admin-entered item';
update public.organizations set is_demo = false where id = '2b000000-0000-4000-8000-000000000011';
update public.catalog_items set display_name = 'Admin-entered item 3' where display_name = 'Admin-entered item 2';
select ok((select is_demo from public.catalog_items where display_name = 'Admin-entered item 3'),
  'item demo state promotes with the organization and is not cleared afterwards');
select throws_ok($$update public.catalog_items set market_side = 'people' where display_name = 'Admin-entered item 3'$$,
  '42501', null, 'even a direct writer cannot move an item to another side');

-- Activation re-checks the discovery category mapping
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(
  $$select item_status from public.create_catalog_item('20000000-0000-0000-0000-000000000001', 'pets', 'Seasonal bath', 'service',
      null, '2c000000-0000-4000-8000-000000000004', 'draft')$$,
  $$values ('draft'::text)$$, 'a draft item maps to an active category');
select results_eq(
  $$select changed from public.create_catalog_item_group('20000000-0000-0000-0000-000000000001', 'pets', 'Bath kits', '2c000000-0000-4000-8000-000000000004')$$,
  $$values (true)$$, 'a group maps to the same category');
select results_eq(
  $$select group_status from public.set_catalog_item_group_status((select id from public.catalog_item_groups where name = 'Bath kits'), 'retire')$$,
  $$values ('retired'::text)$$, 'the group is retired');
set local role postgres;
update public.partner_categories set is_active = false where id = '2c000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.set_catalog_item_status((select id from public.catalog_items where display_name = 'Seasonal bath'), 'activate')$$,
  '23514', null, 'an item cannot become active while mapped to a retired category');
select throws_ok($$select * from public.set_catalog_item_group_status((select id from public.catalog_item_groups where name = 'Bath kits'), 'restore')$$,
  '23514', null, 'a group cannot be restored onto a retired category');
select results_eq(
  $$select group_status, changed from public.set_catalog_item_group_status((select id from public.catalog_item_groups where name = 'Bath kits'), 'restore', 'Category retired', true, null)$$,
  $$values ('active'::text, true)$$, 'restore can explicitly remap the category, so the group is never trapped');
select is((select taxonomy_category_id from public.catalog_item_groups where name = 'Bath kits'), null::uuid, 'the remap is recorded on the group');
select throws_ok($$select * from public.set_catalog_item_group_status((select id from public.catalog_item_groups where name = 'Bath kits'), 'retire', null, true, null)$$,
  '22023', null, 'a remap is only allowed with a restore');
select throws_ok($$select * from public.set_catalog_item_group_status((select id from public.catalog_item_groups where name = 'Bath kits'), 'restore', null, true, '2c000000-0000-4000-8000-000000000001')$$,
  '22023', 'A category remap is only allowed when restoring a retired group', 'a remap on an active group is refused rather than silently ignored');
set local role postgres;
select is((select count(*)::integer from private.audit_events where target_type in ('catalog_item','catalog_item_group')
  and context->>'organization_id' = '20000000-0000-0000-0000-000000000001'), 15,
  'every catalog change writes one audit event; no-ops write none');

select * from finish();
rollback;

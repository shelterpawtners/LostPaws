-- M1 experimental candidate (#253): O14 offer side binding and O04 offer-version
-- scope. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(81);

set local role postgres;

-- Fixtures -------------------------------------------------------------------
-- Org A = Demo PetBiz A (owner ...03), Org B = Demo PetBiz B (owner ...06),
-- Org N = a non-demo synthetic business (owner ...06).
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('31000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'M1 Synthetic Live Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('31000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('31000000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');

insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('32000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('32000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'people', 'Brunch', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('32000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000003', 'pets', 'B Grooming', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('32000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'Treats', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('32000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'Retired group', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '32000000-0000-4000-8000-000000000005';

insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('35000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', '32000000-0000-4000-8000-000000000001', 'service', 'Full groom', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('35000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', null, 'service', 'Nail trim', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('35000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', '32000000-0000-4000-8000-000000000001', 'service', 'Teeth brushing', 'draft', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('35000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'people', '32000000-0000-4000-8000-000000000002', 'product', 'Coffee', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('35000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000003', 'pets', '32000000-0000-4000-8000-000000000003', 'service', 'B groom', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('35000000-0000-4000-8000-000000000006', '20000000-0000-0000-0000-000000000001', 'pets', '32000000-0000-4000-8000-000000000004', 'product', 'Biscuits', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('35000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', null, 'product', 'Old leash', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '35000000-0000-4000-8000-000000000007';

insert into public.offers(id, organization_id, created_by, channel, title, summary, category) values
  ('33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'Groom deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'Legacy deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'rave', 'People deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet', 'B deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'shared', 'Shared deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000006', '31000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet', 'Live deal', 'Synthetic', 'General'),
  ('33000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'Items deal', 'Synthetic', 'General');
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by, status, published_at) values
  ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', 1, 'Groom deal', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'draft', null),
  ('34000000-0000-4000-8000-000000000002', '33000000-0000-4000-8000-000000000002', 1, 'Legacy deal', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'published', now()),
  ('34000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000001', 2, 'Groom deal v2', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'draft', null),
  ('34000000-0000-4000-8000-000000000004', '33000000-0000-4000-8000-000000000004', 1, 'B deal', 'Synthetic', '10000000-0000-0000-0000-000000000006', 'draft', null),
  ('34000000-0000-4000-8000-000000000005', '33000000-0000-4000-8000-000000000007', 1, 'Items deal', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'draft', null),
  ('34000000-0000-4000-8000-000000000006', '33000000-0000-4000-8000-000000000003', 1, 'People deal', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'draft', null),
  ('34000000-0000-4000-8000-000000000007', '33000000-0000-4000-8000-000000000001', 3, 'Groom deal v3', 'Synthetic', '10000000-0000-0000-0000-000000000003', 'draft', null);

-- O14: side binding ------------------------------------------------------------
select lives_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003')$$,
  'a Pets offer binds to the Pets side');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'rave', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a People (rave) offer cannot bind to the Pets side');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'the binding must state the offer''s real channel');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'shared', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a shared-channel offer maps to no single side and cannot bind');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'an offer cannot bind under another tenant');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000003', 'people', 'rave', '10000000-0000-0000-0000-000000000006')$$,
  '23514', null, 'an offer cannot bind to a side its organization has not joined');
select lives_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by) values
  ('33000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'people', 'rave', '10000000-0000-0000-0000-000000000003'),
  ('33000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000003', 'pets', 'pet', '10000000-0000-0000-0000-000000000006'),
  ('33000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003')$$,
  'other fixtures bind on their own tenant and side');
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'people', 'rave', '10000000-0000-0000-0000-000000000003')$$,
  '23505', null, 'an offer has exactly one side binding');
select throws_ok($$update public.offer_market_sides set market_side = 'people', legacy_channel = 'rave'
  where offer_id = '33000000-0000-4000-8000-000000000001'$$,
  'P0001', 'Record is append-only', 'a side is never changed on a bound draft offer');
select throws_ok($$delete from public.offer_market_sides where offer_id = '33000000-0000-4000-8000-000000000001'$$,
  'P0001', 'Record is append-only', 'a side binding is never removed');
select throws_ok($$truncate public.offer_market_sides cascade$$,
  'P0001', 'Record is append-only', 'side bindings cannot be truncated');
select throws_ok($$update public.offers set channel = 'rave' where id = '33000000-0000-4000-8000-000000000001'$$,
  '23503', null, 'a bound offer''s channel cannot change, even as a draft');
select throws_ok($$update public.offers set organization_id = '20000000-0000-0000-0000-000000000003' where id = '33000000-0000-4000-8000-000000000001'$$,
  '23503', null, 'a bound offer cannot move to another tenant');
select lives_ok($$update public.offers set channel = 'rave' where id = '33000000-0000-4000-8000-000000000002'$$,
  'an unbound existing offer keeps today''s behavior (channel still editable)');
select lives_ok($$update public.offers set title = 'Groom deal renamed' where id = '33000000-0000-4000-8000-000000000001'$$,
  'non-identity offer fields of a bound offer stay editable');

-- Side status and demo derivation
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000006'
where organization_id = '31000000-0000-4000-8000-000000000001' and market_side = 'pets';
select throws_ok($$insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values ('33000000-0000-4000-8000-000000000006', '31000000-0000-4000-8000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000006')$$,
  '23514', null, 'an offer cannot bind while its side is paused');
update public.organization_market_sides set status = 'active', status_changed_by = '10000000-0000-0000-0000-000000000006'
where organization_id = '31000000-0000-4000-8000-000000000001' and market_side = 'pets';
insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by, is_demo)
values ('33000000-0000-4000-8000-000000000006', '31000000-0000-4000-8000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000006', true);
select is((select is_demo from public.offer_market_sides where offer_id = '33000000-0000-4000-8000-000000000006'), false,
  'demo state is derived by the server, not taken from the writer');
select is((select is_demo from public.offer_market_sides where offer_id = '33000000-0000-4000-8000-000000000001'), true,
  'an offer of a demo organization binds as demo');

-- O04: scope shapes and relationships ------------------------------------------
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a group scope names its group');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '32000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an all scope names no group');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '32000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a scope cannot use another tenant''s group');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '32000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a Pets scope cannot use a People group');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '32000000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a scope cannot use a retired group');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'people', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a scope uses its offer''s bound side, not another one');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000004', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a scope cannot attach another offer''s version');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000002', '33000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'an unbound published legacy version gets no scope (and is not migrated)');
select lives_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, item_group_revision, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '32000000-0000-4000-8000-000000000001', 99, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'one business-owned group scope on a draft version');
select is((select item_group_revision from public.offer_version_scopes where offer_version_id = '34000000-0000-4000-8000-000000000001'),
  (select revision from public.catalog_item_groups where id = '32000000-0000-4000-8000-000000000001'),
  'the group revision is set by the server to the group''s current revision');
select lives_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'all products and services on a second draft version');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'items', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23505', null, 'a version has one scope');

-- Items scope: one item, several items, tenant and side keys
insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
values ('34000000-0000-4000-8000-000000000005', '33000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', 'items', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select lives_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 42, '10000000-0000-0000-0000-000000000003')$$,
  'one individual item');
select is((select item_revision from public.offer_version_scope_items where item_id = '35000000-0000-4000-8000-000000000002'), 1,
  'the item revision is set by the server');
select lives_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by) values
  ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000003'),
  ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000003')$$,
  'several items, including a draft item');
select is((select count(*)::integer from public.offer_version_scope_items where offer_version_id = '34000000-0000-4000-8000-000000000005'), 3,
  'the items scope lists three items');
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000003', 'pets', 1, '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'an items scope cannot list another tenant''s item');
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'people', 1, '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'an items scope cannot list an item from the other side');
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', 2, '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an items scope cannot list a retired item');
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'items attach only to an items scope');
select throws_ok($$update public.offer_version_scope_items set item_id = '35000000-0000-4000-8000-000000000006'
  where offer_version_id = '34000000-0000-4000-8000-000000000005' and item_id = '35000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'a scope item is removed and re-added, never edited');
select lives_ok($$delete from public.offer_version_scope_items
  where offer_version_id = '34000000-0000-4000-8000-000000000005' and item_id = '35000000-0000-4000-8000-000000000003'$$,
  'a draft scope item can be removed');
select throws_ok($$update public.offer_version_scopes set scope_kind = 'all'
  where offer_version_id = '34000000-0000-4000-8000-000000000005'$$,
  '23503', null, 'an items scope with items cannot silently become all');
select throws_ok($$update public.offer_version_scopes set organization_id = '20000000-0000-0000-0000-000000000003'
  where offer_version_id = '34000000-0000-4000-8000-000000000003'$$,
  '42501', null, 'scope tenant is immutable');

-- Version integrity: publication freezes scope and terms -------------------------
update public.offer_versions set status = 'published', published_at = now() where id = '34000000-0000-4000-8000-000000000005';
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000006', '20000000-0000-0000-0000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'items cannot be added to a published version');
select throws_ok($$delete from public.offer_version_scope_items where offer_version_id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'items cannot be removed from a published version');
select throws_ok($$update public.offer_version_scopes set updated_by = '10000000-0000-0000-0000-000000000003'
  where offer_version_id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'a published scope cannot be edited');
select throws_ok($$delete from public.offer_version_scopes where offer_version_id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'a published scope cannot be deleted');
select throws_ok($$truncate public.offer_version_scopes cascade$$,
  'P0001', 'Record is append-only', 'scopes cannot be truncated');
select throws_ok($$update public.offer_versions set title = 'Changed after publish' where id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'published terms of a bound offer version are immutable');
select throws_ok($$update public.offer_versions set status = 'draft', published_at = null where id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'a published bound version cannot return to draft');
select throws_ok($$delete from public.offer_versions where id = '34000000-0000-4000-8000-000000000005'$$,
  '42501', null, 'a published bound version cannot be deleted');
select lives_ok($$update public.offer_versions set status = 'paused' where id = '34000000-0000-4000-8000-000000000005'$$,
  'the existing lifecycle (pause) still works on a bound version');
select lives_ok($$update public.offer_versions set title = 'Legacy edit' where id = '34000000-0000-4000-8000-000000000002'$$,
  'unbound existing versions are not affected by the new guard');
select throws_ok($$update public.offer_versions set offer_id = '33000000-0000-4000-8000-000000000007' where id = '34000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'a draft version of a bound offer cannot move to another offer');

-- Dynamic group membership (reference rule, not wired to any live path) ----------
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001'), true,
  'a group scope covers an active member');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000003'), false,
  'a draft member is not covered');
update public.catalog_items set status = 'active', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '35000000-0000-4000-8000-000000000003';
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000003'), true,
  'a member activated later is covered (dynamic membership)');
insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by)
values ('35000000-0000-4000-8000-000000000008', '20000000-0000-0000-0000-000000000001', 'pets', '32000000-0000-4000-8000-000000000001', 'service', 'De-shed', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000008'), true,
  'an item added to the group after the scope was written is covered');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000006'), false,
  'an item in another group is not covered');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '35000000-0000-4000-8000-000000000001';
update public.catalog_items set status = 'draft', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '35000000-0000-4000-8000-000000000001';
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000001'), false,
  'a retired then restored item returns as draft and is not covered until activated');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000002'), true,
  'an all scope covers an active same-tenant, same-side item');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000005'), false,
  'an all scope never covers another tenant''s item');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000004'), false,
  'an all scope never covers an item from the other side');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000006'), false,
  'an items scope covers only listed items');

-- Group retirement and restore: never a silent reconnection ----------------------
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '32000000-0000-4000-8000-000000000001';
select is(private.m1_group_scope_state('34000000-0000-4000-8000-000000000001'), 'group_retired',
  'a retired group puts the scope in a retired state');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000008'), false,
  'a retired group scope covers nothing and never widens to all');
update public.catalog_item_groups set status = 'active', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '32000000-0000-4000-8000-000000000001';
select is(private.m1_group_scope_state('34000000-0000-4000-8000-000000000001'), 'reconnection_required',
  'restoring the group does not reconnect the offer by itself');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000008'), false,
  'items stay uncovered until a reconnection is confirmed');
select throws_ok($$insert into public.offer_version_scope_group_confirmations(offer_version_id, item_group_id, group_revision, organization_id, market_side, confirmed_by)
  values ('34000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 2, '20000000-0000-0000-0000-000000000001', 'pets', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a confirmation must be for the current active group revision');
select throws_ok($$insert into public.offer_version_scope_group_confirmations(offer_version_id, item_group_id, group_revision, organization_id, market_side, confirmed_by)
  values ('34000000-0000-4000-8000-000000000003', '32000000-0000-4000-8000-000000000001', 3, '20000000-0000-0000-0000-000000000001', 'pets', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a confirmation applies only to a version whose scope is that group');
select lives_ok($$insert into public.offer_version_scope_group_confirmations(offer_version_id, item_group_id, group_revision, organization_id, market_side, confirmed_by, reason)
  values ('34000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001', 3, '20000000-0000-0000-0000-000000000001', 'pets', '10000000-0000-0000-0000-000000000003', 'Reviewed after restore')$$,
  'an explicit confirmation against the restored revision');
select is(private.m1_group_scope_state('34000000-0000-4000-8000-000000000001'), 'connected',
  'the confirmed scope is connected again');
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000008'), true,
  'active members are covered again after confirmation');
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '32000000-0000-4000-8000-000000000001';
update public.catalog_item_groups set status = 'active', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '32000000-0000-4000-8000-000000000001';
select is(private.m1_group_scope_state('34000000-0000-4000-8000-000000000001'), 'reconnection_required',
  'a later retirement needs a new confirmation');
select throws_ok($$update public.offer_version_scope_group_confirmations set reason = 'edited'$$,
  'P0001', 'Record is append-only', 'confirmations are append-only');

-- Side pause fails closed
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000003'
where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets';
select is(private.m1_scope_covers_item('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000002'), false,
  'a paused side covers nothing');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000007', '33000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a scope cannot be written while the side is paused');
update public.organization_market_sides set status = 'active', status_changed_by = '10000000-0000-0000-0000-000000000003'
where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets';

-- RLS and grants ---------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.offer_version_scopes where organization_id = '20000000-0000-0000-0000-000000000001'), 3,
  'a member of the organization reads its scopes');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.offer_version_scopes where organization_id = '20000000-0000-0000-0000-000000000001')
        + (select count(*)::integer from public.offer_version_scope_items where organization_id = '20000000-0000-0000-0000-000000000001')
        + (select count(*)::integer from public.offer_market_sides where organization_id = '20000000-0000-0000-0000-000000000001')
        + (select count(*)::integer from public.offer_version_scope_group_confirmations where organization_id = '20000000-0000-0000-0000-000000000001'), 0,
  'another organization reads none of them');
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('34000000-0000-4000-8000-000000000004', '33000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000003', 'pets', 'all', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '42501', null, 'even the owning tenant cannot write a scope directly');
select throws_ok($$select private.m1_scope_covers_item('34000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'signed-in users cannot call the reference evaluation rule');
reset role;
set local role anon;
select throws_ok($$select count(*) from public.offer_market_sides$$, '42501', null, 'anon cannot read side bindings');

select * from finish();
rollback;

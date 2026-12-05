-- N1 M1 successor (#253): regression tests for the independent review findings
-- (R1, R3-R9) and the test gaps it listed. R1 across transactions and R2 are in
-- supabase/multi_transaction_tests/. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

set local role postgres;
set constraints all immediate;

-- Fixtures -------------------------------------------------------------------
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('81000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'N1 Live Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('81000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('81000000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('82000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'pets', 'Treats', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('82000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000001', 'pets', 'Empty', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('85000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', '82000000-0000-4000-8000-000000000001', 'service', 'Full groom', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('85000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'pets', null, 'product', 'Dog treat', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('85000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000001', 'pets', '82000000-0000-4000-8000-000000000002', 'product', 'Biscuit', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.offers(id, organization_id, created_by, channel, title, summary, category) values
  ('83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet', 'Bound', 'Synthetic', 'General'),
  ('83000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet', 'Unbound', 'Synthetic', 'General');
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by)
select ('84000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '83000000-0000-4000-8000-000000000001', n,
       'v' || n, 'Synthetic', '10000000-0000-0000-0000-000000000006'
from generate_series(1, 8) n;
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by, status, published_at) values
  ('84000000-0000-4000-8000-000000000090', '83000000-0000-4000-8000-000000000002', 1, 'Unbound draft', 'Synthetic', '10000000-0000-0000-0000-000000000006', 'draft', null),
  ('84000000-0000-4000-8000-000000000091', '83000000-0000-4000-8000-000000000002', 2, 'Unbound live', 'Synthetic', '10000000-0000-0000-0000-000000000006', 'published', now());
insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by) values
  ('83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000006');
-- v1 group scope, v2 items scope, v3 greater value, v4 doubled + all scope,
-- v5 published group scope for evidence, v6 empty items scope, v7 empty group, v8 spare.
insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by) values
  ('84000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'group', '82000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000002', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'items', null, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000004', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'all', null, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000005', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'group', '82000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000006', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'items', null, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000007', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'group', '82000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
values ('84000000-0000-4000-8000-000000000002', '85000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000006');
insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
select ('84000000-0000-4000-8000-0000000000' || v)::uuid, '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', f,
       '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from (values ('03','greater_value'), ('04','doubled'), ('05','doubled'), ('08','doubled')) x(v, f);
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by) values
  ('84000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('84000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000001', 'pets', 'certified', 'percent_off', 1500, '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
select v, '81000000-0000-4000-8000-000000000001', 'pets', t, 'free_item', q, 'Treat', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from (values ('84000000-0000-4000-8000-000000000004'::uuid), ('84000000-0000-4000-8000-000000000005'::uuid)) a(v)
cross join (values ('standard', 1), ('certified', 2)) b(t, q);
update public.offer_versions set status = 'published', published_at = now() where id = '84000000-0000-4000-8000-000000000005';
create temporary table n1_ack(stage text primary key, issues text[]) on commit drop;

-- R3: no silent reconnection through a draft scope update -------------------------
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000006' where id = '82000000-0000-4000-8000-000000000001';
update public.catalog_item_groups set status = 'active', updated_by = '10000000-0000-0000-0000-000000000006' where id = '82000000-0000-4000-8000-000000000001';
select is(private.m1_group_scope_state('84000000-0000-4000-8000-000000000001'), 'reconnection_required', 'R3: the restored group needs a confirmation');
select lives_ok($$update public.offer_version_scopes set updated_by = '10000000-0000-0000-0000-000000000006'
  where offer_version_id = '84000000-0000-4000-8000-000000000001'$$, 'R3: an unrelated draft scope update is allowed');
select is(private.m1_group_scope_state('84000000-0000-4000-8000-000000000001'), 'reconnection_required',
  'R3: an unrelated update does not reconnect the group');
select is((select item_group_revision from public.offer_version_scopes where offer_version_id = '84000000-0000-4000-8000-000000000001'), 1,
  'R3: the scope keeps the revision it was written against');
update public.offer_version_scopes set item_group_id = '82000000-0000-4000-8000-000000000002'
where offer_version_id = '84000000-0000-4000-8000-000000000001';
select is((select item_group_revision from public.offer_version_scopes where offer_version_id = '84000000-0000-4000-8000-000000000001'), 1,
  'R3: pointing the draft at another group records that group''s current revision');

-- R1 (same transaction) and R15: every terms change clears the acknowledgement ---------
update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000006'
where offer_version_id = '84000000-0000-4000-8000-000000000004';
select is(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000004'), '{}'::text[], 'R1: an acknowledged complete version has no issues');
set constraints all deferred;
update public.offer_version_benefits set reward_quantity = 2 where offer_version_id = '84000000-0000-4000-8000-000000000004' and tier = 'standard';
update public.offer_version_benefits set reward_quantity = 4 where offer_version_id = '84000000-0000-4000-8000-000000000004' and tier = 'certified';
set constraints all immediate;
select is(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000004'), array['merchant_terms_not_acknowledged'],
  'R1: a benefit change after the acknowledgement, in the same transaction, makes it stale');
update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000006'
where offer_version_id = '84000000-0000-4000-8000-000000000004';
update public.offer_version_scopes set updated_by = '10000000-0000-0000-0000-000000000006' where offer_version_id = '84000000-0000-4000-8000-000000000004';
select is((select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '84000000-0000-4000-8000-000000000004'), null,
  'R15: a scope change clears the acknowledgement');
update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000006'
where offer_version_id = '84000000-0000-4000-8000-000000000004';
update public.offer_versions set title = 'v4 renamed' where id = '84000000-0000-4000-8000-000000000004';
select is((select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '84000000-0000-4000-8000-000000000004'), null,
  'R15: a change to the draft version''s own terms clears the acknowledgement');
update public.offer_version_benefit_policies set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000006'
where offer_version_id = '84000000-0000-4000-8000-000000000004';
insert into public.offer_locations(offer_version_id, applicability) values ('84000000-0000-4000-8000-000000000004', 'online');
select is((select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '84000000-0000-4000-8000-000000000004'), null,
  'R15: a location change on the draft clears the acknowledgement');

-- R4: bound versions ----------------------------------------------------------------------
select throws_ok($$insert into public.offer_versions(offer_id, version_number, title, summary, created_by, status, published_at)
  values ('83000000-0000-4000-8000-000000000001', 20, 'Pre-published', 'x', '10000000-0000-0000-0000-000000000006', 'published', now())$$,
  '42501', null, 'R4: a bound offer cannot receive an already-published version');
select lives_ok($$insert into public.offer_versions(offer_id, version_number, title, summary, created_by)
  values ('83000000-0000-4000-8000-000000000001', 21, 'New draft', 'x', '10000000-0000-0000-0000-000000000006')$$,
  'R4: a bound offer still receives new draft versions');
select throws_ok($$update public.offer_versions set offer_id = '83000000-0000-4000-8000-000000000001' where id = '84000000-0000-4000-8000-000000000090'$$,
  '42501', null, 'R4: a version cannot be moved into a bound offer');
update public.offer_versions set status = 'published', published_at = '2001-01-01' where id = '84000000-0000-4000-8000-000000000002';
select is((select published_at from public.offer_versions where id = '84000000-0000-4000-8000-000000000002'), now(),
  'R4: the publication time of a bound version is set by the server');
select throws_ok($$update public.offer_versions set status = 'draft' where id = '84000000-0000-4000-8000-000000000002'$$,
  '42501', null, 'R4: a published bound version cannot go back to draft by status alone');
select lives_ok($$delete from public.offer_versions where offer_id = '83000000-0000-4000-8000-000000000001' and version_number = 21$$,
  'R4: an empty draft version of a bound offer can still be deleted');

-- R5: locations and eligibility rules freeze with the version ----------------------------
select throws_ok($$insert into public.offer_locations(offer_version_id, applicability) values ('84000000-0000-4000-8000-000000000002', 'online')$$,
  '42501', null, 'R5: a location cannot be added to a published bound version');
select throws_ok($$insert into public.offer_eligibility_rules(offer_version_id, rule_type, rule_value) values ('84000000-0000-4000-8000-000000000002', 'x', '{}')$$,
  '42501', null, 'R5: an eligibility rule cannot be added to a published bound version');
select lives_ok($$insert into public.offer_locations(offer_version_id, applicability) values ('84000000-0000-4000-8000-000000000091', 'online')$$,
  'R5: unbound versions keep today''s behavior');

-- R6: evidence cites the claim-time state --------------------------------------------------
insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id) values
  ('86000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000001');
create temporary table n1_b on commit drop as select id, tier from public.offer_version_benefits where offer_version_id = '84000000-0000-4000-8000-000000000005';
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision)
  values ('86000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000005', '81000000-0000-4000-8000-000000000001', 'pets', 'standard',
    (select id from n1_b where tier = 'standard'), 'group', '82000000-0000-4000-8000-000000000001', 3)$$,
  '23514', 'Claim evidence needs a connected group scope (reconnection not confirmed)', 'R6: no evidence for a scope that still needs reconnection');
insert into public.offer_version_scope_group_confirmations(offer_version_id, item_group_id, group_revision, organization_id, market_side, confirmed_by)
values ('84000000-0000-4000-8000-000000000005', '82000000-0000-4000-8000-000000000001', 3, '81000000-0000-4000-8000-000000000001', 'pets', '10000000-0000-0000-0000-000000000006');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision)
  values ('86000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000005', '81000000-0000-4000-8000-000000000001', 'pets', 'standard',
    (select id from n1_b where tier = 'standard'), 'group', '82000000-0000-4000-8000-000000000001', 1)$$,
  '23514', 'Claim evidence refers to the current, active group revision', 'R6: evidence cannot cite an older active group revision');
update public.catalog_items set display_name = 'Full groom deluxe', updated_by = '10000000-0000-0000-0000-000000000006' where id = '85000000-0000-4000-8000-000000000001';
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values ('86000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000005', '81000000-0000-4000-8000-000000000001', 'pets', 'standard',
    (select id from n1_b where tier = 'standard'), 'group', '82000000-0000-4000-8000-000000000001', 3, '85000000-0000-4000-8000-000000000001', 1)$$,
  '23514', 'Claim evidence refers to the current, active item revision', 'R6: evidence cannot cite an older item revision');
select lives_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values ('86000000-0000-4000-8000-000000000001', '83000000-0000-4000-8000-000000000001', '84000000-0000-4000-8000-000000000005', '81000000-0000-4000-8000-000000000001', 'pets', 'standard',
    (select id from n1_b where tier = 'standard'), 'group', '82000000-0000-4000-8000-000000000001', 3, '85000000-0000-4000-8000-000000000001', 2)$$,
  'R6: evidence with the current revisions of a confirmed scope is recorded');

-- R9: a doubled pair names the same free-item revision ------------------------------------
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
values ('84000000-0000-4000-8000-000000000008', '81000000-0000-4000-8000-000000000001', 'pets', 'standard', 'free_item', 1, '85000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
update public.catalog_items set display_name = 'Dog treat (large)', updated_by = '10000000-0000-0000-0000-000000000006' where id = '85000000-0000-4000-8000-000000000002';
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('84000000-0000-4000-8000-000000000008', '81000000-0000-4000-8000-000000000001', 'pets', 'certified', 'free_item', 2, '85000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '23514', 'Both tiers name the same free item (same revision)', 'R9: tiers that froze different revisions of the item are rejected');
update public.offer_version_benefits set reward_quantity = 1 where offer_version_id = '84000000-0000-4000-8000-000000000008' and tier = 'standard';
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('84000000-0000-4000-8000-000000000008', '81000000-0000-4000-8000-000000000001', 'pets', 'certified', 'free_item', 2, '85000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  'R9: rewriting the standard tier aligns it with the item''s current revision');

-- Greater value on update (review gap) ---------------------------------------------------
select throws_ok($$update public.offer_version_benefits set percent_bps = 900 where offer_version_id = '84000000-0000-4000-8000-000000000003' and tier = 'certified'$$,
  '23514', null, 'a certified percentage lowered below the standard is rejected on update');

-- Issue rule: items and group branches (review gap) ---------------------------------------
select ok('scope_items_empty' = any(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000006')), 'an empty items scope is reported');
select ok('scope_group_has_no_active_items' = any(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000007')), 'a group with no active items is reported');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000006' where id = '85000000-0000-4000-8000-000000000003';
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000006' where id = '82000000-0000-4000-8000-000000000002';
select ok('scope_group_retired' = any(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000001')), 'a retired group is reported');
update public.catalog_item_groups set status = 'active', updated_by = '10000000-0000-0000-0000-000000000006' where id = '82000000-0000-4000-8000-000000000002';
select ok('scope_group_reconnection_required' = any(private.m1_offer_version_structure_issues('84000000-0000-4000-8000-000000000001')), 'a restored group needing confirmation is reported');

-- Unbound drafts get no structure (non-vacuous version of the M1 check) ------------------
select throws_ok($$insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
  values ('84000000-0000-4000-8000-000000000090', '83000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '23503', null, 'an unbound draft version gets no scope (no side binding)');

-- R8: demo state follows the offer ---------------------------------------------------------
update public.offers set is_demo = true where id = '83000000-0000-4000-8000-000000000001';
insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
values ('84000000-0000-4000-8000-000000000006', '85000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000006');
select is((select is_demo from public.offer_version_scope_items where offer_version_id = '84000000-0000-4000-8000-000000000006'), true,
  'R8: a row written after the offer became demo is demo');

-- R7: an active side for every structural write ---------------------------------------------
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000006'
where organization_id = '81000000-0000-4000-8000-000000000001';
select throws_ok($$insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
  values ('84000000-0000-4000-8000-000000000006', '85000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000006')$$,
  '23514', 'The organization is not active on this market side', 'R7: no scope item while the side is paused');
select throws_ok($$update public.offer_version_benefits set percent_bps = 1600 where offer_version_id = '84000000-0000-4000-8000-000000000003' and tier = 'certified'$$,
  '23514', 'The organization is not active on this market side', 'R7: no benefit change while the side is paused');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('84000000-0000-4000-8000-000000000006', '83000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'pets', 'doubled', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '23514', 'The organization is not active on this market side', 'R7: no new policy while the side is paused');
select lives_ok($$delete from public.offer_version_benefits where offer_version_id = '84000000-0000-4000-8000-000000000003' and tier = 'certified'$$,
  'R7: a draft row can still be removed while the side is paused');

select * from finish();
rollback;

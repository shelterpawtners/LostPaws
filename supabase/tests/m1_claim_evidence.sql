-- M1 experimental candidate (#253): O13 claim-time evidence snapshots (structure
-- only; no live writer). Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

set local role postgres;

-- Fixtures -------------------------------------------------------------------
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('52000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('52000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'Treats', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('55000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', '52000000-0000-4000-8000-000000000001', 'service', 'Full groom', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('55000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', null, 'service', 'Nail trim', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('55000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', '52000000-0000-4000-8000-000000000001', 'service', 'Teeth brushing', 'draft', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('55000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000003', 'pets', null, 'service', 'B groom', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('55000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'people', null, 'product', 'Coffee', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');

insert into public.offers(id, organization_id, created_by, channel, title, summary, category)
select ('53000000-0000-4000-8000-00000000000' || n)::uuid, '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003',
       'pet', 'Evidence deal ' || n, 'Synthetic', 'General'
from generate_series(1, 4) n;
insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
select ('53000000-0000-4000-8000-00000000000' || n)::uuid, '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003'
from generate_series(1, 4) n;
-- Versions: 1 group scope, 2 items scope, 3 all scope, 4 stays draft, 5 = offer 1 v2 (all scope)
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by) values
  ('54000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', 1, 'Group deal', 'Synthetic', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000002', '53000000-0000-4000-8000-000000000002', 1, 'Items deal', 'Synthetic', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000003', '53000000-0000-4000-8000-000000000003', 1, 'All deal', 'Synthetic', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000004', '53000000-0000-4000-8000-000000000004', 1, 'Draft deal', 'Synthetic', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', 2, 'Group deal v2', 'Synthetic', '10000000-0000-0000-0000-000000000003');
insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, item_group_id, created_by, updated_by) values
  ('54000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'group', '52000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000002', '53000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'items', null, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000003', '53000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'all', null, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000004', '53000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'all', null, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('54000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', null, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, item_revision, created_by)
values ('54000000-0000-4000-8000-000000000002', '55000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 1, '10000000-0000-0000-0000-000000000003');
insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
select v.id, v.offer_id, '20000000-0000-0000-0000-000000000001', 'pets', 'doubled', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'
from public.offer_versions v where v.offer_id::text like '53000000-%';
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
select v.id, '20000000-0000-0000-0000-000000000001', 'pets', t.tier, 'free_item', t.q, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'
from public.offer_versions v cross join (values ('standard', 1), ('certified', 2)) t(tier, q) where v.offer_id::text like '53000000-%';
update public.offer_versions set status = 'published', published_at = now()
where id in ('54000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000002',
             '54000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000005');

-- Claims (synthetic, written directly; no claim RPC is changed)
insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id) values
  ('56000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('56000000-0000-4000-8000-000000000002', '53000000-0000-4000-8000-000000000002', '54000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001'),
  ('56000000-0000-4000-8000-000000000003', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000001'),
  ('56000000-0000-4000-8000-000000000004', '53000000-0000-4000-8000-000000000004', '54000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000001'),
  ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002'),
  ('56000000-0000-4000-8000-000000000006', '53000000-0000-4000-8000-000000000002', '54000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002'),
  ('56000000-0000-4000-8000-000000000007', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000002');

create temporary table m1_benefit(version_id uuid, tier text, id uuid) on commit drop;
insert into m1_benefit select offer_version_id, tier, id from public.offer_version_benefits where offer_version_id::text like '54000000-%';

-- Valid evidence -----------------------------------------------------------------
select lives_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision, is_demo)
  values ('56000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'certified',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'certified'),
    'group', '52000000-0000-4000-8000-000000000001', 1, '55000000-0000-4000-8000-000000000001', 1, false)$$,
  'group-scope evidence: version, certified benefit, group revision and item revision');
select results_eq($$select is_demo, recorded_at = now() from public.offer_claim_evidence_snapshots where claim_id = '56000000-0000-4000-8000-000000000001'$$,
  $$values (true, true)$$, 'demo state and record time are set by the server');
select lives_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000002', '53000000-0000-4000-8000-000000000002', '54000000-0000-4000-8000-000000000002',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000002' and tier = 'standard'),
    'items', '55000000-0000-4000-8000-000000000002', 1)$$,
  'items-scope evidence for a listed item');
select lives_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000003', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000003' and tier = 'standard'), 'all')$$,
  'all-scope evidence without an evaluated item');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'), 'group')$$,
  '23514', null, 'a group snapshot names its group (shape)');

-- Version, benefit and claim relationships ---------------------------------------
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000004', '53000000-0000-4000-8000-000000000004', '54000000-0000-4000-8000-000000000004',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000004' and tier = 'standard'), 'all')$$,
  '23514', null, 'evidence never refers to an editable draft version');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'certified',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000005' and tier = 'certified'),
    'group', '52000000-0000-4000-8000-000000000001', 1)$$,
  '23503', null, 'the benefit belongs to the claimed version');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'certified'),
    'group', '52000000-0000-4000-8000-000000000001', 1)$$,
  '23503', null, 'the benefit row matches the applied tier');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000005',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000005' and tier = 'standard'), 'all')$$,
  '23503', null, 'the snapshot version is the claim''s version');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000003', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000001', 1)$$,
  '23503', null, 'the snapshot tenant is the offer''s tenant');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'people', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000001', 1)$$,
  '23503', null, 'the snapshot side is the offer''s bound side');

-- Scope, group and item revisions ---------------------------------------------------
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'), 'all')$$,
  '23503', null, 'the snapshot scope kind is the version''s scope kind');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000002', 1)$$,
  '23503', null, 'the snapshot group is the version''s scope group');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000001', 1, '55000000-0000-4000-8000-000000000002', 1)$$,
  '23503', null, 'a group-scope item belonged to that group in the evaluated revision');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000007', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000003' and tier = 'standard'),
    'all', '55000000-0000-4000-8000-000000000004', 1)$$,
  '23503', null, 'an evaluated item is never another tenant''s item');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000007', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000003' and tier = 'standard'),
    'all', '55000000-0000-4000-8000-000000000005', 1)$$,
  '23503', null, 'an evaluated item is never from the other side');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000007', '53000000-0000-4000-8000-000000000003', '54000000-0000-4000-8000-000000000003',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000003' and tier = 'standard'),
    'all', '55000000-0000-4000-8000-000000000002', 99)$$,
  '23514', null, 'an evaluated item revision must exist (and be active)');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000006', '53000000-0000-4000-8000-000000000002', '54000000-0000-4000-8000-000000000002',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000002' and tier = 'standard'),
    'items', '55000000-0000-4000-8000-000000000001', 1)$$,
  '23503', null, 'an items-scope item must be listed on the version');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000001', 1, '55000000-0000-4000-8000-000000000003', 1)$$,
  '23514', null, 'an evaluated item revision is an active one');
update public.catalog_item_groups set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '52000000-0000-4000-8000-000000000001';
update public.catalog_item_groups set status = 'active', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '52000000-0000-4000-8000-000000000001';
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id,
    scope_kind, item_group_id, item_group_revision)
  values ('56000000-0000-4000-8000-000000000005', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000001',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000001' and tier = 'standard'),
    'group', '52000000-0000-4000-8000-000000000001', 2)$$,
  '23514', null, 'evidence never refers to a retired group revision');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side, tier_applied, benefit_id, scope_kind)
  values ('56000000-0000-4000-8000-000000000001', '53000000-0000-4000-8000-000000000001', '54000000-0000-4000-8000-000000000005',
    '20000000-0000-0000-0000-000000000001', 'pets', 'standard',
    (select id from m1_benefit where version_id = '54000000-0000-4000-8000-000000000005' and tier = 'standard'), 'all')$$,
  '23505', null, 'one evidence snapshot per claim');

-- Historical terms survive later catalog changes --------------------------------------
update public.catalog_items set display_name = 'Full groom deluxe', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '55000000-0000-4000-8000-000000000001';
select is((select r.display_name from public.offer_claim_evidence_snapshots s
           join public.catalog_item_revisions r on r.item_id = s.evaluated_item_id and r.revision = s.evaluated_item_revision
           where s.claim_id = '56000000-0000-4000-8000-000000000001'), 'Full groom',
  'the evaluated item label is the one in force at the claim, after a rename');
select is((select r.name from public.offer_claim_evidence_snapshots s
           join public.catalog_item_group_revisions r on r.group_id = s.item_group_id and r.revision = s.item_group_revision
           where s.claim_id = '56000000-0000-4000-8000-000000000001'), 'Grooming',
  'the group label is the one in force at the claim');

-- Immutability -------------------------------------------------------------------------
select throws_ok($$update public.offer_claim_evidence_snapshots set tier_applied = 'standard' where claim_id = '56000000-0000-4000-8000-000000000001'$$,
  'P0001', 'Record is append-only', 'evidence cannot be edited');
select throws_ok($$delete from public.offer_claim_evidence_snapshots where claim_id = '56000000-0000-4000-8000-000000000001'$$,
  'P0001', 'Record is append-only', 'evidence cannot be deleted');
select throws_ok($$truncate public.offer_claim_evidence_snapshots$$,
  'P0001', 'Record is append-only', 'evidence cannot be truncated');
select throws_ok($$delete from public.offer_claims where id = '56000000-0000-4000-8000-000000000001'$$,
  '23503', null, 'a claim with evidence cannot be deleted');
select throws_ok($$update public.offer_claims set offer_version_id = '54000000-0000-4000-8000-000000000005' where id = '56000000-0000-4000-8000-000000000001'$$,
  '23503', null, 'a claim with evidence cannot move to another version');
select lives_ok($$update public.offer_claims set status = 'utilized' where id = '56000000-0000-4000-8000-000000000001'$$,
  'the existing claim lifecycle is unchanged');

-- Privacy --------------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.offer_claim_evidence_snapshots'::regclass),
  'evidence has RLS enabled');
select ok(not has_table_privilege('anon', 'public.offer_claim_evidence_snapshots', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      and not has_table_privilege('authenticated', 'public.offer_claim_evidence_snapshots', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  'anon and signed-in users have no access to evidence');
select ok(has_table_privilege('service_role', 'public.offer_claim_evidence_snapshots', 'SELECT')
      and not has_table_privilege('service_role', 'public.offer_claim_evidence_snapshots', 'INSERT,UPDATE,DELETE,TRUNCATE'),
  'the service role may read evidence but not write it directly');
select is((select count(*)::integer from information_schema.columns
           where table_schema = 'public' and table_name = 'offer_claim_evidence_snapshots'
             and column_name ~ '(pet|guardian|clinical|eligib|email|phone)'), 0,
  'evidence stores no pet, guardian, clinical, eligibility or contact data');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select count(*) from public.offer_claim_evidence_snapshots$$, '42501', null,
  'even the offer''s owner cannot read evidence directly');

select * from finish();
rollback;

-- M1 experimental candidate (#253): O05 / O12 structured standard and certified
-- benefits. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(74);

set local role postgres;
-- Tier consistency normally runs at commit. Check it per statement here; the
-- deferred path is exercised explicitly below.
set constraints offer_version_benefits_tiers, offer_version_benefit_policies_tiers immediate;

-- Fixtures -------------------------------------------------------------------
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_items(id, organization_id, market_side, kind, display_name, status, created_by, updated_by) values
  ('45000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'product', 'Dog treat', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('45000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'product', 'Old toy', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('45000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000003', 'pets', 'product', 'B treat', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('45000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'people', 'product', 'Coffee', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '45000000-0000-4000-8000-000000000002';

insert into public.offers(id, organization_id, created_by, channel, title, summary, category) values
  ('43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'A deals', 'Synthetic', 'General'),
  ('43000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet', 'B deals', 'Synthetic', 'General'),
  ('43000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet', 'Legacy', 'Synthetic', 'General');
insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by) values
  ('43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'pet', '10000000-0000-0000-0000-000000000003'),
  ('43000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000003', 'pets', 'pet', '10000000-0000-0000-0000-000000000006');
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by)
select ('44000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '43000000-0000-4000-8000-000000000001', n,
       'A deal v' || n, 'Synthetic', '10000000-0000-0000-0000-000000000003'
from generate_series(1, 14) n;
insert into public.offer_versions(id, offer_id, version_number, title, summary, created_by) values
  ('44000000-0000-4000-8000-000000000090', '43000000-0000-4000-8000-000000000002', 1, 'B deal', 'Synthetic', '10000000-0000-0000-0000-000000000006'),
  ('44000000-0000-4000-8000-000000000091', '43000000-0000-4000-8000-000000000003', 1, 'Legacy', 'Synthetic', '10000000-0000-0000-0000-000000000003');

-- Versions: 01 doubled free item, 02 doubled buy-one, 03 certified-only, 04 greater
-- value (percent), 05 greater value (amount), 06 freeze, 07 issues, 08 no policy,
-- 10 doubled (empty), 11 certified-only numeric, 12 certified-only buy-one,
-- 13 greater value with a free item, 14 greater value mixed kinds.

-- Policies ---------------------------------------------------------------------
select lives_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  select ('44000000-0000-4000-8000-0000000000' || v)::uuid, '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', f,
         '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'
  from (values ('01','doubled'), ('02','doubled'), ('03','certified_only'), ('04','greater_value'), ('05','greater_value'),
               ('06','greater_value'), ('07','doubled'), ('10','doubled'), ('11','certified_only'), ('12','certified_only'),
               ('13','greater_value'), ('14','greater_value')) x(v, f)$$,
  'one reward policy per draft version');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000008', '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'tripled', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an unknown reward form is rejected');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000090', '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'doubled', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a policy cannot attach another tenant''s version');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000008', '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'people', 'doubled', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a policy uses the offer''s bound side');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000091', '43000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'doubled', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'an unbound legacy offer gets no structured benefits');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, merchant_terms_acknowledged_at, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000008', '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'doubled', now(), '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a terms acknowledgement names who acknowledged');

-- Benefit shapes -----------------------------------------------------------------
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000008', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a benefit needs its version''s reward policy');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, 500, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a percentage carries no amount');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'amount_off', 500, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an amount names its currency');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'amount_off', 500, 'usd', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a currency is a three-letter upper-case code');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'amount_off', 0, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an amount is a positive number of minor units');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 0, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a percentage is at least one basis point');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 10001, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a percentage is at most 10000 basis points');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a free-item deal names the item');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, buy_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, 1, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a free-item deal has no purchase quantity (that is buy-one)');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'buy_x_get_y', 1, 1, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a buy-one deal states the discount on the free items');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 0, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a quantity is a positive integer');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'special_price', 500, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'special_price is not enabled (B1-OD-11 is open)');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'gold', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'tiers are standard or certified');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a percentage names no free item');

-- Free items from the catalog: same tenant, same side, not retired -----------------
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '45000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a free item cannot come from another tenant');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '45000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23503', null, 'a free item cannot come from the other side');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '45000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a free item cannot be retired');

-- Doubled free item (founder direction 4) --------------------------------------------
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, free_item_revision, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '45000000-0000-4000-8000-000000000001', 7, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'standard tier: one free catalog item');
select is((select free_item_revision from public.offer_version_benefits where offer_version_id = '44000000-0000-4000-8000-000000000001' and tier = 'standard'), 1,
  'the free item revision is set by the server');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 3, '45000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a certified quantity of three times the standard is rejected');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 1, '45000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a certified quantity equal to the standard is rejected');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 2, 'A different treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'both tiers name the same free item');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 2, '45000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'certified tier: exactly twice the standard free quantity');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23505', null, 'one row per tier');
select throws_ok($$update public.offer_version_benefits set reward_quantity = 4
  where offer_version_id = '44000000-0000-4000-8000-000000000001' and tier = 'certified'$$,
  '23514', null, 'changing one tier alone breaks the doubled rule and is rejected');
select lives_ok($$set constraints offer_version_benefits_tiers, offer_version_benefit_policies_tiers deferred;
  update public.offer_version_benefits set reward_quantity = 2
  where offer_version_id = '44000000-0000-4000-8000-000000000001' and tier = 'standard';
  update public.offer_version_benefits set reward_quantity = 4
  where offer_version_id = '44000000-0000-4000-8000-000000000001' and tier = 'certified';
  set constraints offer_version_benefits_tiers, offer_version_benefit_policies_tiers immediate$$,
  'both tiers can change together; the rule is checked when the change completes');
select throws_ok($$set constraints offer_version_benefits_tiers, offer_version_benefit_policies_tiers deferred;
  update public.offer_version_benefits set reward_quantity = 3
  where offer_version_id = '44000000-0000-4000-8000-000000000001' and tier = 'standard';
  set constraints offer_version_benefits_tiers, offer_version_benefit_policies_tiers immediate$$,
  '23514', null, 'a deferred inconsistent change is still rejected at the check');
select results_eq($$select tier, reward_quantity from public.offer_version_benefits
  where offer_version_id = '44000000-0000-4000-8000-000000000001' order by tier$$,
  $$values ('certified'::text, 4), ('standard'::text, 2)$$, 'stored: standard 2, certified 4');

-- Doubled buy-one: same purchase, twice the free quantity ------------------------------
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, get_discount_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'buy_x_get_y', 1, 1, 10000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'standard: buy one, get one free');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, get_discount_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'buy_x_get_y', 2, 2, 10000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'the required purchase quantity is not doubled');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, get_discount_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'buy_x_get_y', 1, 2, 5000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'the discount on the free items is unchanged');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 2, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'doubled tiers use the same kind of deal');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, get_discount_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'buy_x_get_y', 1, 2, 10000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'certified: buy one, get two free');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000010', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a doubled benefit is never a percentage');

-- Certified-only (earlier founder option) ------------------------------------------------
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 1, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'a certified-only free item');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000003', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a certified-only deal has no standard tier');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000011', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'percent_off', 2000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'certified-only numeric deals stay rejected (B1-OD-04 is open)');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, buy_quantity, reward_quantity, get_discount_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000012', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'buy_x_get_y', 1, 1, 10000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'a certified-only buy-one deal');

-- Greater value: same kind, same currency, certified strictly greater ------------------------
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'standard 10% off');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'an equal certified percentage is rejected');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'percent_off', 1500, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'certified 15% off');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'amount_off', 500, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'standard 500 minor units (USD 5.00) off');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'amount_off', 400, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a lower certified amount is rejected');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'amount_off', 700, 'CAD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'tiers never mix currencies');
select lives_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000005', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'amount_off', 700, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  'certified 700 minor units off in the same currency');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_label, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000013', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, 'Treat', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'a greater-value deal is a percentage or an amount');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000014', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
  insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, amount_minor, currency_code, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000014', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'amount_off', 9000, 'USD', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '23514', null, 'tiers of different kinds are never compared');

-- Policy changes and merchant terms ----------------------------------------------------------
select throws_ok($$update public.offer_version_benefit_policies set reward_form = 'certified_only'
  where offer_version_id = '44000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'a form change must still fit the existing tiers');
update public.offer_version_benefit_policies
set merchant_terms_acknowledged_at = '2020-01-01', merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000003'
where offer_version_id = '44000000-0000-4000-8000-000000000012';
select is((select merchant_terms_acknowledged_at from public.offer_version_benefit_policies where offer_version_id = '44000000-0000-4000-8000-000000000012'), now(),
  'the acknowledgement time is set by the server');
update public.offer_version_benefit_policies set reward_form = 'doubled' where offer_version_id = '44000000-0000-4000-8000-000000000012';
select is((select merchant_terms_acknowledged_by from public.offer_version_benefit_policies where offer_version_id = '44000000-0000-4000-8000-000000000012'), null,
  'changing the reward form clears the acknowledgement');

-- Publish-time issues (reference rule) -------------------------------------------------------
insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind, created_by, updated_by)
values ('44000000-0000-4000-8000-000000000007', '43000000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000001', 'pets', 'all', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, reward_quantity, free_item_id, created_by, updated_by) values
  ('44000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'free_item', 1, '45000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('44000000-0000-4000-8000-000000000007', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'free_item', 2, '45000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select is(private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000007'), array['merchant_terms_not_acknowledged'],
  'a complete doubled version still needs the merchant terms acknowledged');
update public.offer_version_benefit_policies
set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = '10000000-0000-0000-0000-000000000003'
where offer_version_id = '44000000-0000-4000-8000-000000000007';
select is(private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000007'), '{}'::text[],
  'a complete, acknowledged version has no issues');
select is(private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000010'),
  array['scope_missing','certified_benefit_missing','standard_benefit_missing','merchant_terms_not_acknowledged'],
  'an empty doubled version lists every missing part');
select is(private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000091'), array['market_side_binding_missing'],
  'an unbound legacy version is not a structured version');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000003'
where id = '45000000-0000-4000-8000-000000000001';
select is(private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000007'), array['free_item_not_active'],
  'a retired free item makes the version fail closed');

-- Freeze on publication ------------------------------------------------------------------------
insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
values ('44000000-0000-4000-8000-000000000006', '20000000-0000-0000-0000-000000000001', 'pets', 'standard', 'percent_off', 1000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
select throws_ok($$update public.offer_version_benefits set tier = 'certified'
  where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'a benefit tier is immutable');
select throws_ok($$update public.offer_version_benefit_policies set organization_id = '20000000-0000-0000-0000-000000000003'
  where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'a policy tenant is immutable');
update public.offer_versions set status = 'published', published_at = now() where id = '44000000-0000-4000-8000-000000000006';
select throws_ok($$update public.offer_version_benefits set percent_bps = 2000 where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'published benefits cannot be edited');
select throws_ok($$delete from public.offer_version_benefits where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'published benefits cannot be deleted');
select throws_ok($$insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind, percent_bps, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000006', '20000000-0000-0000-0000-000000000001', 'pets', 'certified', 'percent_off', 2000, '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'benefits cannot be added after publication');
select throws_ok($$update public.offer_version_benefit_policies set reward_form = 'doubled' where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'a published reward policy cannot be edited');
select throws_ok($$delete from public.offer_version_benefit_policies where offer_version_id = '44000000-0000-4000-8000-000000000006'$$,
  '42501', null, 'a published reward policy cannot be deleted');
select throws_ok($$truncate public.offer_version_benefits cascade$$,
  'P0001', 'Record is append-only', 'benefits cannot be truncated');

-- RLS and grants -------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select ok((select count(*) from public.offer_version_benefits where organization_id = '20000000-0000-0000-0000-000000000001') > 0,
  'the owner reads its organization''s benefits');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.offer_version_benefits where organization_id = '20000000-0000-0000-0000-000000000001')
        + (select count(*)::integer from public.offer_version_benefit_policies where organization_id = '20000000-0000-0000-0000-000000000001'), 0,
  'another organization reads none of them');
select throws_ok($$insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side, reward_form, created_by, updated_by)
  values ('44000000-0000-4000-8000-000000000090', '43000000-0000-4000-8000-000000000002', '20000000-0000-0000-0000-000000000003', 'pets', 'doubled', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '42501', null, 'even the owning tenant cannot write benefits directly');
select throws_ok($$select private.m1_offer_version_structure_issues('44000000-0000-4000-8000-000000000007')$$,
  '42501', null, 'signed-in users cannot call the reference issue rule');
reset role;
set local role anon;
select throws_ok($$select count(*) from public.offer_version_benefits$$, '42501', null, 'anon cannot read benefits');

select * from finish();
rollback;

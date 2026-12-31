-- R3 claim packet (#253): standard-tier claims of structured offers.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R3 Claim Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d100000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('2e100000-0000-4000-8000-000000000001', '2d100000-0000-4000-8000-000000000001', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('2f100000-0000-4000-8000-000000000001', '2d100000-0000-4000-8000-000000000001', 'pets', '2e100000-0000-4000-8000-000000000001', 'service', 'Bath', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2f100000-0000-4000-8000-000000000002', '2d100000-0000-4000-8000-000000000001', 'pets', null, 'product', 'Toy', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid);
create temp table t_codes(k text primary key, code text);
grant all on t_ids, t_codes to authenticated;

create function pg_temp.publish(p_k text, p_draft jsonb) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('2d100000-0000-4000-8000-000000000001', 'pets',
    case when p_draft ? 'ends_at' then p_draft else p_draft || '{"open_ended":true}' end);
  insert into t_ids values (p_k, (select offer_id from public.offer_versions where id = v));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
grant execute on function pg_temp.publish(text, jsonb) to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select pg_temp.publish('group', '{"title":"Bath day","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"group","group_id":"2e100000-0000-4000-8000-000000000001"},"reward_form":"greater_value",
  "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select pg_temp.publish('items1', '{"title":"Toy deal","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"items","item_ids":["2f100000-0000-4000-8000-000000000002"]},"reward_form":"greater_value",
  "benefits":{"standard":{"kind":"amount_off","amount_minor":500,"currency_code":"USD"},"certified":{"kind":"amount_off","amount_minor":1000,"currency_code":"USD"}}}');
select pg_temp.publish('limited', '{"title":"One each","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value","per_guardian_limit":1,
  "benefits":{"standard":{"kind":"percent_off","percent_bps":500},"certified":{"kind":"percent_off","percent_bps":1000}}}');
select pg_temp.publish('certonly', '{"title":"Adopter gift","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"certified_only",
  "benefits":{"certified":{"kind":"free_item","reward_quantity":1,"free_item_label":"Treat"}}}');

-- Privileges
select ok(not has_function_privilege('anon', 'public.claim_structured_offer(uuid,uuid,uuid,uuid,text)', 'EXECUTE'), 'anonymous callers cannot claim');
select ok(has_function_privilege('authenticated', 'public.claim_structured_offer(uuid,uuid,uuid,uuid,text)', 'EXECUTE'), 'signed-in Guardians can claim');

-- Guardian A (user 1) owns Demo Pet A (seed).
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_codes select 'group', redeem_code from public.claim_structured_offer((select v from t_ids where k = 'group'),
  '30000000-0000-0000-0000-000000000001', '2f100000-0000-4000-8000-000000000001');
select is((select count(*)::integer from t_codes where code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$'), 1, 'a claim returns a one-time short code (D5)');
select results_eq($$select tier_applied, benefit->>'kind', benefit->>'percent_bps' from public.claim_structured_offer((select v from t_ids where k = 'group'), '30000000-0000-0000-0000-000000000001')$$,
  $$values ('standard'::text, 'percent_off'::text, '1000'::text)$$, 'a pet without a verified adoption gets the standard tier');
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'group'), '30000000-0000-0000-0000-000000000001', '2f100000-0000-4000-8000-000000000002')$$,
  '23514', 'This offer does not cover that item', 'an item outside the scope is refused');
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'group'), '30000000-0000-0000-0000-000000000002')$$,
  '42501', 'Pet is not under your guardianship', 'another Guardian''s pet is refused');
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'certonly'))$$,
  '23514', 'Choose a pet to claim this offer', 'a pet offer needs a pet (RO-09)');
select throws_ok($$select * from public.claim_structured_offer('00000000-0000-4000-8000-000000000000')$$,
  '23514', 'Offer is not claimable', 'an unknown offer is not claimable');
select lives_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'limited'), '30000000-0000-0000-0000-000000000001')$$, 'the first claim within the business limit works');
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'limited'), '30000000-0000-0000-0000-000000000001')$$,
  '23514', 'Per-user claim limit reached', 'the business-set limit per Guardian is enforced');
insert into t_codes select 'items1', redeem_code from public.claim_structured_offer((select v from t_ids where k = 'items1'), '30000000-0000-0000-0000-000000000001');

-- Evidence (private table; read as the owner of the database)
set local role postgres;
select results_eq($$select e.tier_applied, e.scope_kind, e.item_group_id, e.evaluated_item_id, e.is_demo
  from public.offer_claim_evidence_snapshots e join public.offer_claims c on c.id = e.claim_id
  where c.offer_id = (select v from t_ids where k = 'group') and e.evaluated_item_id is not null$$,
  $$values ('standard'::text, 'group'::text, '2e100000-0000-4000-8000-000000000001'::uuid, '2f100000-0000-4000-8000-000000000001'::uuid, false)$$,
  'each claim records its tier, scope, group and item');
select is((select e.evaluated_item_id from public.offer_claim_evidence_snapshots e join public.offer_claims c on c.id = e.claim_id
  where c.offer_id = (select v from t_ids where k = 'items1')), '2f100000-0000-4000-8000-000000000002'::uuid,
  'a one-item scope names its item automatically (#355 CLAUDE-13)');
select is((select count(*)::integer from public.offer_claims c where c.offer_id = (select v from t_ids where k = 'group')
  and not exists (select 1 from public.offer_claim_evidence_snapshots e where e.claim_id = c.id)), 0, 'no claim is written without its evidence');
select is((select count(*)::integer from private.audit_events where action = 'structured_offer.claim'), 4, 'every claim is audited');
select ok(not has_table_privilege('authenticated', 'public.offer_claim_evidence_snapshots', 'SELECT'), 'claim evidence stays private');

-- Redemption through the existing business flow
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.validate_redemption_code((select code from t_codes where k = 'group'))), 1, 'the business validates the code');
select lives_ok($$select public.confirm_redemption((select code from t_codes where k = 'group'))$$, 'the business redeems a structured claim');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.confirm_redemption((select code from t_codes where k = 'items1'))$$,
  null, null, 'another business cannot redeem it');

-- Paused and limited offers
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select lives_ok($$select * from public.set_structured_offer_status((select v from t_ids where k = 'items1'), 'pause')$$, 'the business pauses an offer');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'items1'))$$,
  '23514', 'Offer is not claimable', 'a paused offer is not claimable');
select lives_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'group'), '30000000-0000-0000-0000-000000000002')$$,
  'a Guardian claims for their own pet');
set local role anon;
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'group'))$$,
  '42501', null, 'anonymous callers are refused');

select * from finish();
rollback;

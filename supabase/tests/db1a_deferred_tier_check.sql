-- DB-1 A fix (#253): the deferred benefit-tier check runs at commit for a
-- signed-in business owner (Codex's report on #311). SET CONSTRAINTS ALL
-- IMMEDIATE fires the deferred triggers as the caller, as a real commit does.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

set local role postgres;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('2e300000-0000-4000-8000-000000000001', '20000000-0000-0000-0000-000000000003', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_items(organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('20000000-0000-0000-0000-000000000003', 'pets', '2e300000-0000-4000-8000-000000000001', 'service', 'Bath', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

select ok((select prosecdef from pg_proc where oid = 'private.m1_check_benefit_tiers()'::regprocedure), 'the deferred tier check runs with definer rights');
select ok(not has_function_privilege('authenticated', 'private.m1_assert_benefit_tiers(uuid)', 'EXECUTE'), 'the tier rule itself stays private');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
-- Codex's case: an owner creates a group-scoped doubled draft with both tiers.
insert into t_ids select 'v', offer_version_id from public.create_structured_offer('20000000-0000-0000-0000-000000000003', 'pets',
  '{"title":"Bath","scope":{"kind":"group","group_id":"2e300000-0000-4000-8000-000000000001"},"reward_form":"doubled",
    "benefits":{"standard":{"kind":"buy_x_get_y","buy_quantity":2,"reward_quantity":1,"get_discount_bps":10000},
                "certified":{"kind":"buy_x_get_y","buy_quantity":2,"reward_quantity":2,"get_discount_bps":10000}}}');
select lives_ok($$set constraints all immediate$$, 'the deferred check passes at commit for the owner');
set constraints all deferred;
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v'), 0,
  '{"benefits":{"standard":{"kind":"buy_x_get_y","buy_quantity":3,"reward_quantity":1,"get_discount_bps":5000},"certified":{"kind":"buy_x_get_y","buy_quantity":3,"reward_quantity":2,"get_discount_bps":5000}}}')$$,
  'an owner edits both tiers');
select lives_ok($$set constraints all immediate$$, 'the deferred check passes at commit after an edit');
set constraints all deferred;
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v'), 1, '{"reward_form":"certified_only","benefits":{"standard":null}}')$$,
  'an owner switches to certified-only');
select lives_ok($$set constraints all immediate$$, 'the deferred check passes at commit after a form change');

select * from finish();
rollback;

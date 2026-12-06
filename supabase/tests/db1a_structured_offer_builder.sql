-- DB-1 A (#253, #311): structured offer builder operations and the public
-- structured-offer list. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(78);

set local role postgres;

-- Fixtures -------------------------------------------------------------------
-- L: a live (non-demo) business owned by user 6, with a publisher (1) and a
-- member (2). A: the seeded demo business owned by user 3 (another tenant).
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'DB1A Live Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'publisher', 'active'),
  ('2d000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d000000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
insert into public.catalog_item_groups(id, organization_id, market_side, name, created_by, updated_by) values
  ('2e000000-0000-4000-8000-000000000001', '2d000000-0000-4000-8000-000000000001', 'pets', 'Grooming', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.catalog_items(id, organization_id, market_side, item_group_id, kind, display_name, status, created_by, updated_by) values
  ('2f000000-0000-4000-8000-000000000001', '2d000000-0000-4000-8000-000000000001', 'pets', '2e000000-0000-4000-8000-000000000001', 'service', 'Bath', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2f000000-0000-4000-8000-000000000002', '2d000000-0000-4000-8000-000000000001', 'pets', null, 'product', 'Toy', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2f000000-0000-4000-8000-000000000003', '2d000000-0000-4000-8000-000000000001', 'pets', null, 'product', 'Old leash', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2f000000-0000-4000-8000-000000000004', '20000000-0000-0000-0000-000000000001', 'pets', null, 'product', 'Other tenant item', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
update public.catalog_items set status = 'retired', updated_by = '10000000-0000-0000-0000-000000000006'
where id = '2f000000-0000-4000-8000-000000000003';

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

create function pg_temp.full_draft() returns jsonb language sql as $$
  select jsonb_build_object(
    'title', 'Bath day', 'summary', 'Half off a bath', 'terms', 'One per visit.',
    'redemption_instructions', 'Show the code at the desk.',
    'scope', jsonb_build_object('kind', 'group', 'group_id', '2e000000-0000-4000-8000-000000000001'),
    'reward_form', 'doubled',
    'benefits', jsonb_build_object(
      'standard', jsonb_build_object('kind', 'free_item', 'reward_quantity', 1, 'free_item_label', 'Treat'),
      'certified', jsonb_build_object('kind', 'free_item', 'reward_quantity', 2, 'free_item_label', 'Treat')))
$$;
grant execute on function pg_temp.full_draft() to authenticated;

-- Privilege envelope --------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.create_structured_offer(uuid, text, jsonb, uuid)', 'EXECUTE'), 'anon cannot create offers');
select ok(not has_function_privilege('anon', 'public.publish_structured_offer(uuid, integer)', 'EXECUTE'), 'anon cannot publish');
select ok(has_function_privilege('anon', 'public.public_structured_offers(uuid,text,uuid)', 'EXECUTE'), 'anyone can read the public list');
select ok(not has_table_privilege('authenticated', 'public.offer_version_benefits', 'INSERT,UPDATE,DELETE'), 'benefits stay RPC-write only');
select ok(not has_table_privilege('authenticated', 'public.offer_market_sides', 'INSERT,UPDATE,DELETE'), 'side bindings stay RPC-write only');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('create_structured_offer','save_structured_offer_draft','acknowledge_structured_offer_terms',
    'preview_structured_offer','publish_structured_offer','start_structured_offer_revision','set_structured_offer_status','public_structured_offers')
    and p.prosecdef and p.proconfig @> array['search_path=""']), 8, 'all eight operations are definer functions with an empty search path');

-- Create ----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'o1', offer_id from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Bath day","summary":"Half off a bath","redemption_instructions":"Show the code at the desk."}', '2a000000-0000-4000-8000-000000000001');
insert into t_ids select 'v1', id from public.offer_versions where offer_id = (select v from t_ids where k = 'o1');
select results_eq($$select version_number, draft_revision, changed from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Bath day","summary":"Half off a bath","redemption_instructions":"Show the code at the desk."}', '2a000000-0000-4000-8000-000000000001')$$,
  $$values (1, 0, false)$$, 'replaying a create request returns the same draft');
select is((select offer_id from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Bath day","summary":"Half off a bath","redemption_instructions":"Show the code at the desk."}', '2a000000-0000-4000-8000-000000000001')),
  (select v from t_ids where k = 'o1'), 'the replay names the same offer');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{"title":"Other"}', '2a000000-0000-4000-8000-000000000001')$$,
  '22023', 'Request id was already used with different details', 'a reused request id with different details is refused');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'people', '{}')$$,
  '23514', 'The organization is not active on this market side', 'an inactive side is refused');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'cats', '{}')$$,
  '22023', 'Market side must be pets or people', 'an unknown side is refused');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{"colour":"red"}')$$,
  '22023', 'Unknown draft field: colour', 'unknown draft fields are refused');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{"destination_url":"http://shop.example"}')$$,
  '22023', 'The link must be an https:// address', 'links must be https');
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{"starts_at":"2027-02-01T00:00:00Z","ends_at":"2027-01-01T00:00:00Z"}')$$,
  '22023', 'The end must be after the start', 'the end must follow the start');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{}')$$,
  '42501', 'Organization not found or not authorized', 'a plain member cannot create offers');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets', '{}')$$,
  '42501', 'Organization not found or not authorized', 'another tenant cannot create offers here');

set local role postgres;
select results_eq($$select market_side, legacy_channel::text from public.offer_market_sides where offer_id = (select v from t_ids where k = 'o1')$$,
  $$values ('pets', 'pet')$$, 'the side is fixed at creation (CLAUDE-1)');
select results_eq($$select o.status::text, o.title, o.is_demo, o.current_version_id = (select v from t_ids where k = 'v1') from public.offers o where o.id = (select v from t_ids where k = 'o1')$$,
  $$values ('draft', 'Bath day', false, true)$$, 'the offer starts as a draft that mirrors its title');
select throws_ok($$update public.offer_market_sides set market_side = 'people' where offer_id = (select v from t_ids where k = 'o1')$$,
  'P0001', 'Record is append-only', 'the side never changes');

-- Save -------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 5, '{"title":"x"}')$$,
  '40001', 'The draft changed since it was read', 'a stale revision is refused');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), null, '{"title":"x"}')$$,
  '22023', 'A change states the draft revision it read', 'a save states its revision');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0,
  '{"benefits":{"certified":{"kind":"percent_off","percent_bps":1000}}}')$$,
  '23514', 'Choose a reward form before the benefits', 'benefits need a reward form first');
select is((select issues from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0, '{"title":"Bath day"}')),
  array['terms_missing','scope_missing','benefit_policy_missing'], 'a save reports what still blocks publishing');
select results_eq($$select draft_revision, issues from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 1, pg_temp.full_draft())$$,
  $$values (2, array['merchant_terms_not_acknowledged'])$$, 'a complete draft only needs the terms acknowledgement');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2,
  '{"benefits":{"certified":{"kind":"free_item","reward_quantity":3,"free_item_label":"Treat"}}}')$$,
  '23514', 'The certified free quantity is exactly twice the standard quantity', 'the doubled rule is enforced at save');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2,
  '{"benefits":{"standard":{"kind":"free_item","reward_quantity":1}}}')$$,
  '22023', 'The standard benefit does not have the fields its kind needs, or a value is out of range', 'a benefit needs its kind''s fields');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2,
  '{"scope":{"kind":"items","item_ids":["2f000000-0000-4000-8000-000000000003"]}}')$$,
  '23514', 'An offer scope cannot include a retired catalog item', 'a retired item cannot be in scope');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2,
  '{"scope":{"kind":"items","item_ids":["2f000000-0000-4000-8000-000000000004"]}}')$$,
  '23503', 'Catalog item not found for this organization and side', 'another tenant''s item cannot be in scope');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2, '{"scope":{"kind":"group"}}')$$,
  '22023', 'A group scope names exactly one group', 'a group scope names its group');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 2, '{"title":"x"}')$$,
  '42501', 'Offer not found or not authorized', 'another tenant cannot edit the draft');
select throws_ok($$select * from public.preview_structured_offer((select v from t_ids where k = 'v1'))$$,
  '42501', 'Offer not found or not authorized', 'another tenant cannot preview the draft');
select is((select count(*)::integer from public.offer_version_scopes where offer_version_id = (select v from t_ids where k = 'v1')), 0,
  'another tenant cannot read the draft scope');

-- Preview, acknowledge, publish ------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select results_eq($$select ready, offer->>'scope_kind', offer->>'scope_group_name', offer->'certified_benefit'->>'reward_quantity', offer->>'market_side'
  from public.preview_structured_offer((select v from t_ids where k = 'v1'))$$,
  $$values (false, 'group', 'Grooming', '2', 'pets')$$, 'a member previews the draft as it would appear');
select throws_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'v1'), 2)$$,
  '42501', 'Offer not found or not authorized', 'a plain member cannot publish');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'v1'), 2)$$,
  '23514', 'The offer is not ready to publish', 'publishing without the acknowledgement is refused');
select throws_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v1'), 1)$$,
  '40001', 'The draft changed since it was read', 'a stale acknowledgement is refused');
select results_eq($$select draft_revision, acknowledged_at is not null from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v1'), 2)$$,
  $$values (3, true)$$, 'the business acknowledges the terms last');
select results_eq($$select ready, issues from public.preview_structured_offer((select v from t_ids where k = 'v1'))$$,
  $$values (true, '{}'::text[])$$, 'the preview is ready');
select results_eq($$select version_number, version_status, published_at is not null from public.publish_structured_offer((select v from t_ids where k = 'v1'), 3)$$,
  $$values (1, 'published', true)$$, 'the version is published');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 3, '{"title":"Changed"}')$$,
  '23514', 'Only a draft version can be changed', 'a published version is immutable');

-- Public list --------------------------------------------------------------------------------
set local role anon;
select results_eq($$select title, market_side, scope_kind, scope_group_name, reward_form,
  standard_benefit->>'reward_quantity', certified_benefit->>'reward_quantity', certified_benefit->>'free_item_label', applicability
  from public.public_structured_offers()$$,
  $$values ('Bath day', 'pets', 'group', 'Grooming', 'doubled', '1', '2', 'Treat', array['online'])$$,
  'anyone sees the published structured offer');
select is((select count(*)::integer from public.public_structured_offers(null, 'people')), 0, 'the side filter applies');
select is((select count(*)::integer from public.public_active_offers() where offer_id = (select v from t_ids where k = 'o1')), 0,
  'structured offers stay out of the legacy list (CLAUDE-3)');

-- Legacy commands and claims (CLAUDE-3, CLAUDE-4) ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.claim_offer((select v from t_ids where k = 'o1'))$$,
  '23514', 'Structured offers open for claims in a later release', 'structured offers cannot be claimed yet');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.revise_partner_offer((select v from t_ids where k = 'o1'), '{"title":"x","summary":"y"}')$$,
  '23514', 'This offer uses the structured offer builder', 'the legacy edit refuses structured offers');
select throws_ok($$select public.set_partner_offer_state((select v from t_ids where k = 'o1'), 'pause')$$,
  '23514', 'This offer uses the structured offer builder', 'the legacy state command refuses structured offers');
select throws_ok($$select public.duplicate_partner_offer((select v from t_ids where k = 'o1'))$$,
  '23514', 'This offer uses the structured offer builder', 'the legacy duplicate refuses structured offers');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.revise_partner_offer((select v from t_ids where k = 'o1'), '{"title":"x","summary":"y"}')$$,
  '42501', 'Not authorized to manage this offer', 'another tenant learns nothing about the offer kind');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'legacy', public.create_partner_offer('2d000000-0000-4000-8000-000000000001',
  '{"title":"Legacy deal","summary":"Still works","terms":"Terms","redemption_instructions":"Ask"}');
select is(public.set_partner_offer_state((select v from t_ids where k = 'legacy'), 'publish'), 'published', 'legacy offers still publish');
set local role anon;
select is((select count(*)::integer from public.public_active_offers() where offer_id = (select v from t_ids where k = 'legacy')), 1,
  'legacy offers are still listed');
select is((select count(*)::integer from public.public_structured_offers() where offer_id = (select v from t_ids where k = 'legacy')), 0,
  'legacy offers are not in the structured list');

-- Revisions ---------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'v2', offer_version_id from public.start_structured_offer_revision((select v from t_ids where k = 'o1'));
select results_eq($$select offer_version_id = (select v from t_ids where k = 'v2'), version_number, draft_revision, changed
  from public.start_structured_offer_revision((select v from t_ids where k = 'o1'))$$,
  $$values (true, 2, 0, false)$$, 'one open draft per offer');
select results_eq($$select (select count(*)::integer from public.offer_version_benefits where offer_version_id = (select v from t_ids where k = 'v2')),
  (select scope_kind from public.offer_version_scopes where offer_version_id = (select v from t_ids where k = 'v2')),
  (select merchant_terms_acknowledged_at is null from public.offer_version_benefit_policies where offer_version_id = (select v from t_ids where k = 'v2'))$$,
  $$values (2, 'group', true)$$, 'the revision copies scope and benefits but not the acknowledgement');
select is((select issues from public.save_structured_offer_draft((select v from t_ids where k = 'v2'), 0,
  '{"title":"Bath week","benefits":{"standard":{"kind":"free_item","reward_quantity":2,"free_item_label":"Treat"},"certified":{"kind":"free_item","reward_quantity":4,"free_item_label":"Treat"}}}')),
  array['merchant_terms_not_acknowledged'], 'the revision is edited on its own');
set local role anon;
select is((select title from public.public_structured_offers() where offer_id = (select v from t_ids where k = 'o1')), 'Bath day',
  'the live version stays public while the revision is a draft');
set local role authenticated;
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v2'), 1)$$, 'the revision is acknowledged');
select is((select version_status from public.publish_structured_offer((select v from t_ids where k = 'v2'), 2)), 'published', 'the revision is published');
select results_eq($$select version_number, status from public.offer_versions where offer_id = (select v from t_ids where k = 'o1') order by version_number$$,
  $$values (1, 'archived'), (2, 'published')$$, 'the previous version is archived (CLAUDE-5)');
set local role anon;
select results_eq($$select version_number, title, certified_benefit->>'reward_quantity' from public.public_structured_offers() where offer_id = (select v from t_ids where k = 'o1')$$,
  $$values (2, 'Bath week', '4')$$, 'the public list shows only the current version');

-- Status ------------------------------------------------------------------------------------------
set local role authenticated;
select results_eq($$select offer_status, changed from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'pause')$$,
  $$values ('suspended', true)$$, 'a live offer is paused');
select results_eq($$select offer_status, changed from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'pause')$$,
  $$values ('suspended', false)$$, 'pausing again changes nothing');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers()), 0, 'a paused offer is not public');
set local role authenticated;
select results_eq($$select offer_status, changed from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'resume')$$,
  $$values ('active', true)$$, 'a paused offer resumes');
select throws_ok($$select * from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'delete')$$,
  '22023', 'Action must be pause, resume or end', 'unknown actions are refused');
select results_eq($$select offer_status, changed from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'end')$$,
  $$values ('expired', true)$$, 'an offer is ended');
select throws_ok($$select * from public.start_structured_offer_revision((select v from t_ids where k = 'o1'))$$,
  '23514', 'This offer has ended', 'an ended offer takes no new versions');
select throws_ok($$select * from public.set_structured_offer_status((select v from t_ids where k = 'o1'), 'resume')$$,
  '23514', 'This offer has ended', 'ending is final');

-- Items scope, greater value, scheduling ------------------------------------------------------------
insert into t_ids select 'v3', offer_version_id from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Toy and bath","summary":"Save on both","terms":"Terms","redemption_instructions":"Ask",
    "scope":{"kind":"items","item_ids":["2f000000-0000-4000-8000-000000000001","2f000000-0000-4000-8000-000000000002"]},
    "reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":1500}}}');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v3'), 0,
  '{"benefits":{"certified":{"kind":"percent_off","percent_bps":900}}}')$$,
  '23514', 'The certified percentage is greater than the standard one', 'certified must be greater than standard');
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v3'), 0)$$, 'an items offer is acknowledged');
select lives_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'v3'), 1)$$, 'an items offer is published');
set local role anon;
select results_eq($$select scope_item_names, standard_benefit->>'percent_bps', certified_benefit->>'percent_bps' from public.public_structured_offers()
  where offer_version_id = (select v from t_ids where k = 'v3')$$,
  $$values (array['Bath','Toy'], '1000', '1500')$$, 'an items offer lists its item names and basis points');

set local role authenticated;
insert into t_ids select 'v4', offer_version_id from public.create_structured_offer('2d000000-0000-4000-8000-000000000001', 'pets',
  jsonb_set(pg_temp.full_draft(), '{starts_at}', to_jsonb((now() + interval '7 days')::text)));
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v4'), 0)$$, 'a future offer is acknowledged');
select is((select version_status from public.publish_structured_offer((select v from t_ids where k = 'v4'), 1)), 'scheduled', 'a future start publishes as scheduled');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers() where offer_version_id = (select v from t_ids where k = 'v4')), 0,
  'a scheduled offer is not public before it starts');

-- Demo isolation --------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids select 'v5', offer_version_id from public.create_structured_offer('20000000-0000-0000-0000-000000000001', 'pets',
  '{"title":"Demo deal","summary":"Demo","terms":"Terms","redemption_instructions":"Ask","scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"amount_off","amount_minor":500,"currency_code":"usd"},"certified":{"kind":"amount_off","amount_minor":1000,"currency_code":"USD"}}}');
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v5'), 0)$$, 'a demo business acknowledges');
select is((select version_status from public.publish_structured_offer((select v from t_ids where k = 'v5'), 1)), 'published', 'a demo business publishes');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers() where offer_version_id = (select v from t_ids where k = 'v5')), 0,
  'demo offers never reach the public list');

-- Audit ------------------------------------------------------------------------------------------
set local role postgres;
select is((select count(*)::integer from private.audit_events where target_id = (select v from t_ids where k = 'o1')
  and action in ('structured_offer.create','structured_offer.save_draft','structured_offer.acknowledge_terms','structured_offer.publish',
                 'structured_offer.start_revision','structured_offer.pause','structured_offer.resume','structured_offer.end')), 12,
  'every structured change is audited');

select * from finish();
rollback;

-- R3 (#253, CODEX-15): structured offers linked to events.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Event Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d800000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
-- Events: E1 published, E2 draft, E3 published demo, E4 published (to be removed).
insert into public.events(id, organization_id, created_by, audience, category, title, summary, status, published_at, is_demo) values
  ('2e800000-0000-4000-8000-000000000001', '2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'human', 'festival', 'Lost Lands', 'S', 'active', now(), false),
  ('2e800000-0000-4000-8000-000000000002', '2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'human', 'festival', 'Draft fest', 'S', 'draft', null, false),
  ('2e800000-0000-4000-8000-000000000003', '2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'human', 'festival', 'Demo fest', 'S', 'active', now(), true),
  ('2e800000-0000-4000-8000-000000000004', '2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'human', 'festival', 'Gone fest', 'S', 'active', now(), false);
-- A legacy offer linked to E1, for the conversion case.
insert into public.offers(id, organization_id, created_by, channel, title, summary, category, classification, status, published_at, event_id)
values ('2a800000-0000-4000-8000-000000000001', '2d800000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'rave',
        'Festival deal', 'Old', 'General', 'partner_published', 'active', now(), '2e800000-0000-4000-8000-000000000001');
insert into public.offer_versions(id, offer_id, version_number, title, summary, terms, status, published_at, created_by, redemption_instructions)
values ('2b800000-0000-4000-8000-000000000001', '2a800000-0000-4000-8000-000000000001', 1, 'Festival deal', 'Old', 'Old terms', 'published', now(),
        '10000000-0000-0000-0000-000000000006', 'Show the code');
update public.offers set current_version_id = '2b800000-0000-4000-8000-000000000001' where id = '2a800000-0000-4000-8000-000000000001';
create temp table t_ids(k text primary key, v uuid, o uuid);
grant all on t_ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids(k, v, o) select 'a', offer_version_id, offer_id from public.create_structured_offer('2d800000-0000-4000-8000-000000000001', 'people',
  '{"title":"Fest sticker","summary":"S","terms":"T","scope":{"kind":"all"},"reward_form":"greater_value","event_id":"2e800000-0000-4000-8000-000000000001",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select is((select event_id from public.offer_versions where id = (select v from t_ids where k = 'a')),
  '2e800000-0000-4000-8000-000000000001'::uuid, 'a new offer can name its event');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'a'), 0, '{"event_id":"2e800000-0000-4000-8000-000000000002"}')$$,
  '23503', 'Event not found or not published', 'an unpublished event is refused');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'a'), 0, '{"event_id":"2e800000-0000-4000-8000-000000000003"}')$$,
  '23514', 'A demo event cannot be linked to a live offer', 'a demo event is refused for a live offer');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'a'), 0, '{"event_id":"00000000-0000-4000-8000-000000000000"}')$$,
  '23503', 'Event not found or not published', 'an unknown event is refused');
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'a'), 0, '{"event_id":null}')$$, 'the link can be cleared');
select is((select event_id from public.offer_versions where id = (select v from t_ids where k = 'a')), null::uuid, 'cleared');
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'a'), 1, '{"event_id":"2e800000-0000-4000-8000-000000000004"}')$$, 'and set again');
select results_eq($$select event_id, event_title from public.preview_structured_offer((select v from t_ids where k = 'a')) p,
    jsonb_to_record(p.offer) as x(event_id uuid, event_title text)$$,
  $$values ('2e800000-0000-4000-8000-000000000004'::uuid, 'Gone fest'::text)$$, 'the preview shows the event');
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'a'), 2)$$, 'acknowledged');
select lives_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'a'), 3)$$, 'published');

set local role anon;
select results_eq($$select title, event_title from public.public_structured_offers(p_event_id => '2e800000-0000-4000-8000-000000000004')$$,
  $$values ('Fest sticker'::text, 'Gone fest'::text)$$, 'the public list filters by event');
select is((select count(*)::integer from public.public_structured_offers(p_event_id => '2e800000-0000-4000-8000-000000000001')), 0,
  'other events do not list it');
select is((select count(*)::integer from public.public_structured_offers('2d800000-0000-4000-8000-000000000001', 'people')), 1,
  'existing two-argument calls still work');

set local role authenticated;
-- A revision carries the event; published terms stay frozen.
insert into t_ids(k, v) select 'a2', offer_version_id from public.start_structured_offer_revision((select o from t_ids where k = 'a'));
select is((select event_id from public.offer_versions where id = (select v from t_ids where k = 'a2')),
  '2e800000-0000-4000-8000-000000000004'::uuid, 'a revision carries the event');
select throws_ok($$update public.offer_versions set event_id = '2e800000-0000-4000-8000-000000000001' where id = (select v from t_ids where k = 'a')$$,
  '42501', null, 'a published version''s event is frozen');

-- Converting a legacy offer carries its legacy event.
insert into t_ids(k, v) select 'c', offer_version_id from public.convert_legacy_offer('2a800000-0000-4000-8000-000000000001', 'people');
select is((select event_id from public.offer_versions where id = (select v from t_ids where k = 'c')),
  '2e800000-0000-4000-8000-000000000001'::uuid, 'a converted offer keeps its legacy event');

select lives_ok($$set constraints all immediate$$, 'deferred checks pass for the signed-in business');

-- An event removed with its business: the link clears, nothing else changes.
set local role postgres;
select lives_ok($$delete from public.events where id = '2e800000-0000-4000-8000-000000000004'$$, 'removing an event is not blocked by frozen versions');
select is((select event_id from public.offer_versions where id = (select v from t_ids where k = 'a')), null::uuid, 'the published link clears');
select is((select title from public.offer_versions where id = (select v from t_ids where k = 'a')), 'Fest sticker', 'the rest of the published terms are unchanged');
select ok(not has_function_privilege('authenticated', 'private.db1a_start_revision_core(uuid)', 'EXECUTE'), 'the wrapped writers stay private');

select * from finish();
rollback;

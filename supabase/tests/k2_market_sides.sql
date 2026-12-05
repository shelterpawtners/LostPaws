-- K2 experimental candidate (#253): B08 / LC-1 market sides and participation.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

set local role postgres;

-- Seed personas: 0003 owns demo org A (pet_business); 0006 owns demo org B;
-- 0007 owns the RAVE vendor org; 0004 owns the shelter; 0005 is platform admin.
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'publisher', 'active'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'member', 'active'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000007', 'administrator', 'active');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'K2 Synthetic Live Biz', 'active', false),
  ('2b000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'K2 Synthetic Suspended Biz', 'suspended', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2b000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'owner', 'active');

-- Reference data and legacy compatibility
select results_eq(
  $$select code, label, legacy_channel::text from public.market_sides order by sort_order$$,
  $$values ('pets'::text, 'For Pets'::text, 'pet'::text), ('people', 'For People', 'rave')$$,
  'two market sides map to the legacy pet and rave channels');
select is(private.market_sides_for_channel('shared'), array['pets','people'], 'legacy shared channel maps to both sides');
select is(private.market_sides_for_channel('pet'), array['pets'], 'legacy pet channel maps to pets');
select is(private.market_sides_for_channel('rave'), array['people'], 'legacy rave channel maps to people');
select is((select count(*)::integer from public.organization_market_sides), 0, 'no existing organization is converted or backfilled');
select throws_ok($$update public.market_sides set code = 'animals' where code = 'pets'$$, '42501', null, 'market side codes are immutable');
select throws_ok($$delete from public.market_sides where code = 'people'$$, 'P0001', 'Record is append-only', 'market sides cannot be deleted');

-- Privilege envelope
select ok(has_table_privilege('anon', 'public.market_sides', 'SELECT'), 'anon may read market side reference data');
select ok(not has_table_privilege('anon', 'public.organization_market_sides', 'SELECT'), 'anon cannot read side participation');
select ok(not has_table_privilege('authenticated', 'public.organization_market_sides', 'INSERT,UPDATE,DELETE'), 'signed-in users cannot write participation directly');
select ok(not has_table_privilege('authenticated', 'public.organization_market_side_events', 'INSERT,UPDATE,DELETE'), 'signed-in users cannot write participation history');
select ok(not has_function_privilege('anon', 'public.set_organization_market_side(uuid,text,text,text)', 'EXECUTE'), 'anon cannot call the side RPC');

-- Owner activates pets, repeats it, then adds people: one business, both sides
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(
  $$select result_status, result_revision, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'activate')$$,
  $$values ('active'::text, 1, true)$$, 'owner activates the pets side');
select results_eq(
  $$select result_status, result_revision, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'activate')$$,
  $$values ('active'::text, 1, false)$$, 'repeating the same request is an idempotent no-op');
select results_eq(
  $$select result_status, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'people', 'activate', 'Festival menu')$$,
  $$values ('active'::text, true)$$, 'the same business also joins the people side');
select is((select count(*)::integer from public.organization_market_sides where organization_id = '20000000-0000-0000-0000-000000000001'), 2,
  'one organization participates on both sides');
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'cats', 'activate')$$,
  '22023', null, 'unknown side is rejected');
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'delete')$$,
  '22023', null, 'unknown action is rejected');

-- Unauthorized roles and tenants
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'pause')$$,
  '42501', null, 'a publisher cannot change sides');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'pause')$$,
  '42501', null, 'a member cannot change sides');
select is((select count(*)::integer from public.organization_market_sides where organization_id = '20000000-0000-0000-0000-000000000001'), 2,
  'a member can read its organization''s sides');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'pause')$$,
  '42501', null, 'another organization''s owner cannot change sides');
select is((select count(*)::integer from public.organization_market_sides where organization_id = '20000000-0000-0000-0000-000000000001'), 0,
  'another organization''s owner cannot read sides');
select throws_ok($$select * from public.set_organization_market_side('2b000000-0000-4000-8000-000000000002', 'pets', 'activate')$$,
  '42501', null, 'a non-active organization cannot activate a side');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000002', 'pets', 'activate')$$,
  '42501', null, 'a shelter organization cannot join a marketplace side (K2-D1)');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'pause')$$,
  '42501', 'Authentication required', 'a call without a user is rejected');

-- Administrator pauses; history and audit are recorded
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select results_eq(
  $$select result_status, result_revision, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'pets', 'pause', 'Seasonal closure')$$,
  $$values ('paused'::text, 2, true)$$, 'an administrator pauses the pets side');
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000003', 'pets', 'pause')$$,
  '42501', null, 'pausing a side of an organization the caller does not manage is rejected');

set local role postgres;
select results_eq(
  $$select from_status, to_status, actor_id::text, reason from public.organization_market_side_events
    where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets' order by revision$$,
  $$values (null::text, 'active'::text, '10000000-0000-0000-0000-000000000003'::text, null::text),
           ('active', 'paused', '10000000-0000-0000-0000-000000000007', 'Seasonal closure')$$,
  'every transition is in the append-only history with actor and reason');
select ok((select paused_at is not null and ended_at is null from public.organization_market_sides
  where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets'), 'paused timestamps follow the status');
select is((select count(*)::integer from private.audit_events
  where target_id = '20000000-0000-0000-0000-000000000001' and action like 'organization_market_side.%'), 3,
  'each change writes one audit event; no-ops write none');
select throws_ok($$update public.organization_market_side_events set reason = 'edited' where organization_id = '20000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Record is append-only', 'history cannot be edited');
select throws_ok($$delete from public.organization_market_side_events where organization_id = '20000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Record is append-only', 'history cannot be deleted');
select throws_ok($$delete from public.organization_market_sides where organization_id = '20000000-0000-0000-0000-000000000001'$$,
  'P0001', 'Record is append-only', 'participation is never deleted, even by the database owner');
select throws_ok($$update public.organization_market_sides set market_side = 'people'
  where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets'$$,
  '42501', null, 'participation identity is immutable');
select throws_ok($$update public.organization_market_sides set status_reason = 'note'
  where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets'$$,
  '23514', null, 'only a status transition may update a side row');
select throws_ok($$insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
  values ('20000000-0000-0000-0000-000000000002', 'pets', 'active', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000004')$$,
  '42501', null, 'even a direct writer cannot put a shelter on a marketplace side');
select throws_ok($$insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
  values ('20000000-0000-0000-0000-000000000003', 'pets', 'paused', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006')$$,
  '23514', null, 'a side cannot start paused');

-- End and restart keeps first activation; an ended side cannot be paused
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq(
  $$select result_status, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'people', 'end')$$,
  $$values ('ended'::text, true)$$, 'owner ends the people side');
select throws_ok($$select * from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'people', 'pause')$$,
  '23514', null, 'an ended side cannot be paused');
select results_eq(
  $$select result_status, result_revision, changed from public.set_organization_market_side('20000000-0000-0000-0000-000000000001', 'people', 'activate')$$,
  $$values ('active'::text, 3, true)$$, 'an ended side can be restarted with history kept');
select ok((select s.first_activated_at = e.created_at and s.ended_at is null
  from public.organization_market_sides s join public.organization_market_side_events e
    on e.organization_id = s.organization_id and e.market_side = s.market_side and e.revision = 1
  where s.organization_id = '20000000-0000-0000-0000-000000000001' and s.market_side = 'people'), 'restart keeps the first activation time');

-- Demo state derived from organization flags (LC-0 dependency noted privately) and platform admin
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq(
  $$select result_status, changed from public.set_organization_market_side('2b000000-0000-4000-8000-000000000001', 'pets', 'activate')$$,
  $$values ('active'::text, true)$$, 'a platform admin can activate a side');
set local role postgres;
select ok((select is_demo from public.organization_market_sides where organization_id = '20000000-0000-0000-0000-000000000001' and market_side = 'pets'),
  'a demo organization''s side is demo');
select ok((select not is_demo from public.organization_market_sides where organization_id = '2b000000-0000-4000-8000-000000000001'),
  'a live organization''s side is not demo');
update public.organizations set is_demo = true where id = '2b000000-0000-4000-8000-000000000001';
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000005'
  where organization_id = '2b000000-0000-4000-8000-000000000001';
update public.organizations set is_demo = false where id = '2b000000-0000-4000-8000-000000000001';
update public.organization_market_sides set status = 'active', status_changed_by = '10000000-0000-0000-0000-000000000005'
  where organization_id = '2b000000-0000-4000-8000-000000000001';
select ok((select is_demo from public.organization_market_sides where organization_id = '2b000000-0000-4000-8000-000000000001'),
  'demo state promotes and never silently clears');
update public.organization_market_sides set status = 'paused', status_changed_by = '10000000-0000-0000-0000-000000000005'
  where organization_id = '2b000000-0000-4000-8000-000000000001';
update public.organizations set status = 'suspended' where id = '2b000000-0000-4000-8000-000000000001';
select throws_ok($$update public.organization_market_sides set status = 'active', status_changed_by = '10000000-0000-0000-0000-000000000005'
  where organization_id = '2b000000-0000-4000-8000-000000000001'$$,
  '42501', 'Organization is not active', 'even a direct writer cannot reactivate a side of a suspended organization');
select lives_ok($$update public.organization_market_sides set status = 'ended', status_changed_by = '10000000-0000-0000-0000-000000000005'
  where organization_id = '2b000000-0000-4000-8000-000000000001'$$,
  'a suspended organization''s side can still be ended');

select * from finish();
rollback;

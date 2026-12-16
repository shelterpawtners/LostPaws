-- #252 audit P1 gaps: organization access requests can be decided, store
-- requests can be worked through statuses, both audited.
-- Seed users: 01/02 Guardians, 03 owns Demo PetBiz A (20..01), 04 owns Demo
-- Shelter B (20..02), 05 platform admin, 06 owns Demo PetBiz B (20..03).
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create temp table t_req(k text primary key, id uuid);
grant all on t_req to anon, authenticated;

set local role authenticated;
-- Guardian A asks to join PetBiz A and claims ownership of Shelter B.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
with r as (
  insert into public.organization_access_requests(organization_id, requester_id, request_type, reason)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'membership', 'r252 join')
  returning id)
insert into t_req select 'a_join', id from r;
with r as (
  insert into public.organization_access_requests(organization_id, requester_id, request_type, reason)
  values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'ownership_claim', 'r252 claim')
  returning id)
insert into t_req select 'a_claim', id from r;
-- Guardian B asks to join PetBiz A.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
with r as (
  insert into public.organization_access_requests(organization_id, requester_id, request_type, reason)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'membership', 'r252 join')
  returning id)
insert into t_req select 'b_join', id from r;

-- Queue visibility
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::int from public.organization_access_request_queue()
           where id in (select id from t_req)), 2,
  'the PetBiz A owner sees the two membership requests for their organization');
select is((select count(*)::int from public.organization_access_request_queue() where requester_email is not null), 0,
  'an organization manager does not see requester email');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select is((select count(*)::int from public.organization_access_request_queue()
           where id in (select id from t_req)), 0,
  'the Shelter B owner does not see the ownership claim on their organization (platform review)');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::int from public.organization_access_request_queue()
           where id in (select id from t_req)), 0,
  'another organization''s owner sees none of them');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::int from public.organization_access_request_queue()
           where id in (select id from t_req) and requester_email is not null), 3,
  'a platform admin sees all three, with requester email');

-- Refusals
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'approve')$$,
  '42501', 'You cannot review this request.', 'a non-manager cannot approve');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'approve')$$,
  '42501', 'You cannot review this request.', 'the requester cannot approve their own request');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_claim'), 'approve')$$,
  '42501', 'You cannot review this request.', 'an organization owner cannot decide an ownership claim');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'maybe')$$,
  '22023', 'Choose approve or decline.', 'an unknown decision is refused');
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'approve', 'owner')$$,
  '22023', 'Choose member, publisher or administrator.', 'a manager cannot grant owner through a membership request');
select is((select status from public.organization_access_requests where id=(select id from t_req where k='a_join')), 'pending',
  'refused attempts leave the request pending');

-- Approve
select is((select d.status || '/' || d.membership_role
           from public.decide_organization_access_request((select id from t_req where k='a_join'), 'approve', 'publisher', 'Welcome') d),
  'approved/publisher', 'the owner approves a membership request as publisher');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select role || '/' || status from public.organization_memberships
           where organization_id='20000000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000001'),
  'publisher/active', 'approving creates the active membership (read by the new member)');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select reviewed_by::text || '/' || (reviewed_at is not null)::text || '/' || resolution_reason
           from public.organization_access_requests where id=(select id from t_req where k='a_join')),
  '10000000-0000-0000-0000-000000000003/true/Welcome', 'the decision records who, when and why');
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'approve')$$,
  'P0001', 'This request was already approved.', 'a second approval is refused');
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='a_join'), 'decline')$$,
  'P0001', 'This request was already approved.', 'a decline after approval is refused');

-- Decline
select is((select d.status || '/' || coalesce(d.membership_role, '-')
           from public.decide_organization_access_request((select id from t_req where k='b_join'), 'decline') d),
  'declined/-', 'the owner declines a membership request');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::int from public.organization_memberships
           where organization_id='20000000-0000-0000-0000-000000000001' and user_id='10000000-0000-0000-0000-000000000002'),
  0, 'declining creates no membership (read by the requester)');

-- Platform admin approves the ownership claim
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select d.membership_role from public.decide_organization_access_request((select id from t_req where k='a_claim'), 'approve') d),
  'owner', 'a platform admin approves an ownership claim as owner');

-- Anonymous callers
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.organization_access_request_queue()$$, '42501', null, 'anon cannot read the queue');
select throws_ok($$select * from public.decide_organization_access_request((select id from t_req where k='b_join'), 'approve')$$,
  '42501', null, 'anon cannot decide');

-- Store requests
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into public.store_products(id, slug, name, short_description, price_minor, category, brand, availability, status)
values ('52520000-0000-4000-8000-000000000001', 'r252-request-product', 'R252 Request Product', 'A test product.', 900,
        'stickers', 'LostPaws', 'in_stock', 'active');
insert into t_req select 's1', (public.create_store_request('52520000-0000-4000-8000-000000000001', 'Req', 'req@example.invalid')).id;
insert into t_req select 's2', (public.create_store_request('52520000-0000-4000-8000-000000000001', 'Req', 'req@example.invalid')).id;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.set_store_request_status((select id from t_req where k='s1'), 'contacted')$$,
  '42501', 'Only platform administrators can update store requests.', 'a non-admin cannot change a store request');
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select public.set_store_request_status((select id from t_req where k='s1'), 'contacted')$$,
  '42501', null, 'anon cannot change a store request');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select status || '/' || (contacted_at is not null)::text
           from public.set_store_request_status((select id from t_req where k='s1'), 'contacted')),
  'contacted/true', 'an admin marks a new request contacted');
select is((select status || '/' || (fulfilled_at is not null)::text
           from public.set_store_request_status((select id from t_req where k='s1'), 'fulfilled')),
  'fulfilled/true', 'an admin marks a contacted request fulfilled');
select throws_ok($$select public.set_store_request_status((select id from t_req where k='s1'), 'declined')$$,
  'P0001', 'A fulfilled request cannot move to declined.', 'a finished request cannot move again');
select is((select status || '/' || (declined_at is not null)::text
           from public.set_store_request_status((select id from t_req where k='s2'), 'declined')),
  'declined/true', 'an admin declines a new request');

-- Audit (read as the owner of private.audit_events)
reset role;
select is((select string_agg(actor_id::text || ':' || (context->>'from') || '>' || (context->>'to'), ',' order by id)
           from private.audit_events where target_id=(select id from t_req where k='s1') and action='store_request.status'),
  '10000000-0000-0000-0000-000000000005:new>contacted,10000000-0000-0000-0000-000000000005:contacted>fulfilled',
  'each store request status change is audited with the actor');
select is((select count(*)::int from private.audit_events
           where action='organization_access_request.membership_granted'
             and context->>'request_id' in (select id::text from t_req where k in ('a_join','a_claim'))),
  2, 'each membership grant is audited');

select * from finish();
rollback;

-- CB4 (#442, gap from #252): signed-in requesters see and cancel their own
-- new Store requests; everything else about the queue stays admin-only.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into public.store_products(id, slug, name, short_description, price_minor, category, brand, availability, status)
values ('5cb40000-0000-4000-8000-000000000001', 'cb4-request-product', 'CB4 Request Product', 'A CB4 test product.', 900,
        'stickers', 'LostPaws', 'in_stock', 'active');

create temp table t_req(k text primary key, id uuid);
grant all on t_req to anon, authenticated;

-- Requester A (signed in) files two requests; anonymous visitor files one.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_req select 'a1', (public.create_store_request('5cb40000-0000-4000-8000-000000000001', 'Req A', 'a@example.invalid')).id;
insert into t_req select 'a2', (public.create_store_request('5cb40000-0000-4000-8000-000000000001', 'Req A', 'a@example.invalid')).id;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
insert into t_req select 'anon', (public.create_store_request('5cb40000-0000-4000-8000-000000000001', 'Anon', 'anon@example.invalid')).id;

-- Reading
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.store_requests where product_id = '5cb40000-0000-4000-8000-000000000001'), 2,
  'a signed-in requester sees exactly their own requests');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.store_requests where product_id = '5cb40000-0000-4000-8000-000000000001'), 0,
  'another signed-in user sees none of them');
set local role anon;
select is((select count(*)::integer from public.store_requests), 0, 'anon reads no requests');

-- Cancelling
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.cancel_store_request((select id from t_req where k = 'a1'))$$,
  'P0002', 'Request not found', 'another user cannot cancel (and learns nothing)');
select throws_ok($$select * from public.cancel_store_request((select id from t_req where k = 'anon'))$$,
  'P0002', 'Request not found', 'nobody can cancel an anonymous request');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select status || '/' || changed::text from public.cancel_store_request((select id from t_req where k = 'a1'))),
  'closed/true', 'the requester cancels a new request');
select ok((select cancelled_by_requester_at is not null and closed_at is not null from public.store_requests where id = (select id from t_req where k = 'a1')),
  'the cancel is stamped and distinguishable from an admin close');
select is((select changed from public.cancel_store_request((select id from t_req where k = 'a1'))), false,
  'repeating the cancel is a no-op');
select lives_ok($$update public.store_requests set notes = 'edited' where id = (select id from t_req where k = 'a2')$$,
  'a requester direct update runs');
select is((select notes from public.store_requests where id = (select id from t_req where k = 'a2')), null,
  '... but changes nothing (admin-only update policy)');
set local role anon;
select throws_ok($$select * from public.cancel_store_request((select id from t_req where k = 'a2'))$$,
  '42501', null, 'anon cannot call cancel');

-- Admin acts first: the requester can no longer cancel.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
update public.store_requests set status = 'contacted', contacted_at = now() where id = (select id from t_req where k = 'a2');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.cancel_store_request((select id from t_req where k = 'a2'))$$,
  '55000', 'This request is already being handled', 'a contacted request cannot be cancelled by the requester');

-- Boundaries that stay
select is((select count(*)::integer from pg_policies where schemaname = 'public' and tablename = 'store_requests'
           and cmd in ('DELETE', 'ALL')), 0, 'no policy lets anyone delete requests');
set local role postgres;
select throws_ok($$update public.store_requests set cancelled_by_requester_at = now() where id = (select id from t_req where k = 'a2')$$,
  '23514', null, 'a requester-cancel stamp requires the closed status');
select is((select count(*)::integer from public.store_requests where id = (select id from t_req where k = 'anon') and requester_id is null), 1,
  'anonymous requests keep no requester');

select * from finish();
rollback;

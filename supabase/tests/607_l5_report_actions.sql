-- L5 (#607): answering, submitting, disputes, suspensions and who may do each.
-- Synthetic data only; everything is rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06, counter
-- staff (member) 10..07, another shop's owner 10..03.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('5b010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L5 Shop', 'active', false),
  ('5b010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'L5 Other', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5b010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('5b010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5b010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select g, 'people', 'active', u, u from (values
  ('5b010000-0000-4000-8000-000000000001'::uuid, '10000000-0000-0000-0000-000000000006'::uuid),
  ('5b010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003')) x(g, u);
create temp table t(k text primary key, id uuid);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.shop() returns uuid language sql as $$ select '5b010000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.other() returns uuid language sql as $$ select '5b010000-0000-4000-8000-000000000002'::uuid $$;
create function pg_temp.publish(p_k text, p_org uuid) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer(p_org, 'people',
    '{"title":"Dinner","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
      "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t select p_k, offer_id from public.offer_versions where id = v;
end $$;
create function pg_temp.redeem(p_k text, p_offer text, p_at timestamptz, p_status text default 'confirmed', p_demo boolean default false)
returns uuid language plpgsql as $$
declare rid uuid;
begin
  insert into public.redemptions(offer_id, offer_version_id, guardian_id, partner_organization_id, status, confirmed_at, confirmed_by, is_demo)
  select o.id, o.current_version_id, '10000000-0000-0000-0000-000000000001', o.organization_id,
         p_status, p_at, '10000000-0000-0000-0000-000000000006', p_demo
  from public.offers o where o.id = pg_temp.id(p_offer) returning id into rid;
  if p_k is not null then insert into t values (p_k, rid); end if;
  return rid;
end $$;
create function pg_temp.events(p_org uuid, p_kind text, p_month date default '2026-12-01') returns text language sql security definer as $$
  select count(*)::text || coalesce(':' || string_agg(step_day::text, ',' order by seq), '')
  from public.business_report_events where organization_id = p_org and kind = p_kind and month = p_month $$;
create function pg_temp.delivered(p_org uuid, p_month date default '2026-12-01') returns void language sql security definer as $$
  insert into public.business_report_events(organization_id, month, kind) values (p_org, p_month, 'warning_delivered') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('offer', pg_temp.shop());
select pg_temp.act(3);
select pg_temp.publish('offer2', pg_temp.other());
set local role postgres;
-- "Today" is set by the test, and rows are stamped at noon Detroit that day.
alter table public.business_report_events alter column created_at set default coalesce(
  (nullif(current_setting('l5.today', true), '')::date + time '12:00') at time zone 'America/Detroit', now());
create or replace function private.br_today() returns date language sql stable set search_path = '' as $$
  select nullif(current_setting('l5.today', true), '')::date $$;
create function pg_temp.today(p date) returns void language sql as $$ select set_config('l5.today', p::text, true) $$;
create function pg_temp.line(p_k text, p_month date default '2026-12-01') returns text language sql as $$
  select concat_ws(' ', coalesce(answer, '-'), coalesce(is_late, false), coalesce(review_outcome, '-'), counted)
  from public.business_month_report_lines(pg_temp.shop(), p_month) where redemption_id = pg_temp.id(p_k) $$;
create function pg_temp.answer(p_k text, p_answer text, p_note text default null) returns void language sql as $$
  select public.answer_business_report_line(pg_temp.shop(), pg_temp.id(p_k), p_answer, p_note) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.redeem('a', 'offer', '2026-12-05 12:00-05');
select pg_temp.redeem('b', 'offer', '2026-12-06 12:00-05');
select pg_temp.redeem('c', 'offer', '2026-12-07 12:00-05');
select pg_temp.redeem('rev', 'offer', '2026-12-08 12:00-05', 'reversed');
select pg_temp.redeem('x', 'offer2', '2026-12-09 12:00-05');
select pg_temp.redeem('n', 'offer', '2027-01-09 12:00-05');

-- Who may call what ----------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', f, 'EXECUTE'), 'signed out cannot run ' || f) from unnest(array[
  'public.business_month_reports(uuid)', 'public.business_month_report_lines(uuid,date)',
  'public.answer_business_report_line(uuid,uuid,text,text)', 'public.submit_business_month_report(uuid,date)',
  'public.platform_business_report_queue()', 'public.platform_resolve_report_dispute(uuid,text,text)',
  'public.platform_lift_business_suspension(uuid,date,text)', 'public.platform_run_business_report_clock()']) f;
select ok(not has_function_privilege('authenticated', f, 'EXECUTE'), 'no client can run ' || f) from unnest(array[
  'private.br_report_rows(uuid,date)', 'private.br_run_clock(date)']) f;
select ok(not has_table_privilege(r, 'public.business_report_events', p), r || ' has no ' || p || ' on the events table')
  from unnest(array['anon', 'authenticated']) r, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p;

select pg_temp.today('2027-01-03');
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.business_month_reports(pg_temp.shop())$$, '42501', null, 'signed out: no report');
select throws_ok($$select * from public.platform_business_report_queue()$$, '42501', null, 'signed out: no queue');
set local role authenticated;
-- Ordinary member 7, a Guardian 1, another business's owner 3.
create function pg_temp.refused(p_n integer, p_who text) returns setof text language plpgsql as $$
begin
  perform pg_temp.act(p_n);
  return next throws_ok('select * from public.business_month_reports(pg_temp.shop())', '42501', null, p_who || ' cannot see the report');
  return next throws_ok($q$select * from public.business_month_report_lines(pg_temp.shop(), '2026-12-01')$q$, '42501', null, p_who || ' cannot see its lines');
  return next throws_ok($q$select pg_temp.answer('a', 'confirmed')$q$, '42501', null, p_who || ' cannot answer');
  return next throws_ok($q$select public.submit_business_month_report(pg_temp.shop(), '2026-12-01')$q$, '42501', null, p_who || ' cannot submit');
end $$;
select pg_temp.refused(7, 'counter staff');
select pg_temp.refused(1, 'a Guardian');
select pg_temp.refused(3, 'another business');
-- The house helper can_manage_org also admits the platform administrator.
select pg_temp.act(5);
select lives_ok($$select * from public.business_month_reports(pg_temp.shop())$$, 'the platform administrator can read a report');
create function pg_temp.not_admin(p_n integer, p_who text) returns setof text language plpgsql as $$
begin
  perform pg_temp.act(p_n);
  return next throws_ok('select * from public.platform_business_report_queue()', '42501', null, p_who || ' cannot see the queue');
  return next throws_ok($q$select public.platform_resolve_report_dispute(pg_temp.id('a'), 'rejected', 'note')$q$, '42501', null, p_who || ' cannot resolve');
  return next throws_ok($q$select public.platform_lift_business_suspension(pg_temp.shop(), '2026-12-01', 'note')$q$, '42501', null, p_who || ' cannot lift');
  return next throws_ok('select public.platform_run_business_report_clock()', '42501', null, p_who || ' cannot run the clock');
end $$;
select pg_temp.not_admin(6, 'a business owner');
select pg_temp.not_admin(7, 'counter staff');
select pg_temp.not_admin(1, 'a Guardian');
select pg_temp.act(3);
select is((select count(*)::integer from public.business_month_report_lines(pg_temp.other(), '2026-12-01')), 1,
  'the other business sees only its own line');
select throws_ok($$select public.answer_business_report_line(pg_temp.other(), pg_temp.id('a'), 'disputed', 'not ours')$$, 'P0002', null,
  'and cannot answer for another''s redemption through its own report');

-- Answering and disputes -----------------------------------------------------------------------------
select pg_temp.act(6);
select is((select redemption_count || ' ' || unanswered_count from public.business_month_reports(pg_temp.shop()) where month = '2026-12-01'),
  '4 3', 'four redemptions, three to answer; a reversed one needs none');
select throws_ok($$select pg_temp.answer('a', 'maybe')$$, '22023', null, 'an unknown answer is refused');
select throws_ok($$select pg_temp.answer('a', 'disputed', '  ')$$, '22023', null, 'a dispute needs a note');
select throws_ok($$select pg_temp.answer('rev', 'confirmed')$$, '55000', null, 'a reversed redemption cannot be answered');
select throws_ok($$select public.submit_business_month_report(pg_temp.shop(), '2026-12-01')$$, '55000', null, 'an incomplete report cannot be submitted');
select throws_ok($$select public.submit_business_month_report(pg_temp.shop(), '2026-11-01')$$, 'P0002', null, 'there is no November report');
select pg_temp.answer('a', 'confirmed');
select pg_temp.today('2027-01-08');
select pg_temp.answer('b', 'disputed', 'Not our sale');
select is(pg_temp.line('b'), 'disputed f - f', 'a dispute on day 7 is in time and is not counted');
select pg_temp.today('2027-01-09');
select pg_temp.answer('c', 'disputed', 'Entered twice');
select is(pg_temp.line('c'), 'disputed t - f', 'a dispute on day 8 is late and reverses the count');
select is((select counted_count || ' ' || disputed_count from public.business_month_reports(pg_temp.shop()) where month = '2026-12-01'),
  '1 2', 'one counts, two are disputed');
select pg_temp.act(5);
select is((select string_agg(concat_ws(' ', item_kind, is_late, state), '; ' order by is_late) from public.platform_business_report_queue()
  where organization_id = pg_temp.shop()), 'dispute f open; dispute t open', 'both disputes, the late one marked, wait for review');
select throws_ok($$select public.platform_resolve_report_dispute(pg_temp.id('c'), 'rejected', ' ')$$, '22023', null, 'a review needs a note');
select throws_ok($$select public.platform_resolve_report_dispute(pg_temp.id('c'), 'maybe', 'note')$$, '22023', null, 'and a known outcome');
select throws_ok($$select public.platform_resolve_report_dispute(pg_temp.id('a'), 'upheld', 'note')$$, 'P0002', null, 'nothing to review on a confirmed line');
select public.platform_resolve_report_dispute(pg_temp.id('b'), 'upheld', 'Shop is right');
select public.platform_resolve_report_dispute(pg_temp.id('c'), 'rejected', 'The sale happened');
select is((select count(*)::integer from public.platform_business_report_queue() where organization_id = pg_temp.shop()), 0, 'reviewed disputes leave the queue');
select pg_temp.act(6);
select is(pg_temp.line('b') || ' / ' || pg_temp.line('c'), 'disputed f upheld f / disputed t rejected t', 'upheld stays out, rejected counts again');
select throws_ok($$select pg_temp.answer('c', 'disputed', 'again')$$, '55000', null, 'a reviewed dispute cannot be reopened by the business');
select lives_ok($$select public.submit_business_month_report(pg_temp.shop(), '2026-12-01')$$, 'the complete report is submitted');
select is((select state from public.business_month_reports(pg_temp.shop()) where month = '2026-12-01'), 'submitted', 'and shows as submitted');
select throws_ok($$select public.submit_business_month_report(pg_temp.shop(), '2026-12-01')$$, '55000', null, 'only once');
set local role postgres;
select is((select string_agg(status, ',' order by confirmed_at) from public.redemptions where partner_organization_id = pg_temp.shop() and confirmed_at < '2027-01-01'),
  'confirmed,confirmed,confirmed,reversed', 'no redemption row was changed');
select private.br_run_clock('2027-03-01');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due') || ' ' || pg_temp.events(pg_temp.shop(), 'warning_due'), '0 0',
  'a submitted report gets no reminder or warning');

-- Pending suspension, cleared by a complete report after day 45 ---------------------------------------
select private.br_run_clock('2027-03-25');  -- day 52 of the January report
select pg_temp.today('2027-03-25');
set local role authenticated;
select pg_temp.act(5);
select is((select string_agg(state, ',') from public.platform_business_report_queue()
  where organization_id = pg_temp.shop() and item_kind = 'suspension' and month = '2027-01-01'), 'pending', 'the queue shows the pending suspension');
select pg_temp.act(6);
select pg_temp.answer('n', 'confirmed');
select public.submit_business_month_report(pg_temp.shop(), '2027-01-01');
set local role postgres;
select pg_temp.delivered(pg_temp.shop(), '2027-01-01');
select private.br_run_clock('2027-03-26');
select is(pg_temp.events(pg_temp.shop(), 'suspended', '2027-01-01'), '0', 'a complete report after day 45 clears the pending suspension');

-- A suspension, lifted by a complete report, or by Jim with a note ------------------------------------
select pg_temp.delivered(pg_temp.other());
select private.br_run_clock('2027-02-16');
select pg_temp.redeem('j', 'offer', '2027-02-09 12:00-05');
select pg_temp.delivered(pg_temp.shop(), '2027-02-01');
select private.br_run_clock('2027-04-20');
select pg_temp.today('2027-04-20');
set local role authenticated;
select pg_temp.act(5);
select throws_ok($$select public.platform_lift_business_suspension(pg_temp.other(), '2026-12-01', ' ')$$, '22023', null, 'lifting needs a note');
select lives_ok($$select public.platform_lift_business_suspension(pg_temp.other(), '2026-12-01', 'Spoke with the owner')$$, 'an administrator lifts it with a note');
select throws_ok($$select public.platform_lift_business_suspension(pg_temp.other(), '2026-12-01', 'again')$$, 'P0002', null, 'there is nothing left to lift');
set local role postgres;
select private.br_run_clock('2027-04-21');
select is(split_part(pg_temp.events(pg_temp.other(), 'suspended'), ':', 1) || ' ' || split_part(pg_temp.events(pg_temp.other(), 'suspension_lifted'), ':', 1),
  '1 1', 'a lifted suspension is not applied again');
set local role authenticated;
select pg_temp.act(6);
select is((select state from public.business_month_reports(pg_temp.shop()) where month = '2027-02-01'), 'suspended', 'the shop sees it is suspended');
select pg_temp.answer('j', 'confirmed');
select public.submit_business_month_report(pg_temp.shop(), '2027-02-01');
select is((select state from public.business_month_reports(pg_temp.shop()) where month = '2027-02-01'), 'submitted', 'a complete report lifts the suspension');
set local role postgres;
select is(split_part(pg_temp.events(pg_temp.shop(), 'suspension_lifted', '2027-02-01'), ':', 1), '1', 'and the lift is recorded');

-- Append only ----------------------------------------------------------------------------------------
select throws_ok($$update public.business_report_events set note = 'x' where organization_id = pg_temp.shop()$$, '55000', null, 'events cannot be edited');
select throws_ok($$delete from public.business_report_events where organization_id = pg_temp.shop()$$, '55000', null, 'or deleted');

select * from finish();
rollback;

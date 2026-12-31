-- L5 (#607): the monthly business report schedule. Days are Detroit calendar days,
-- day 0 is the 1st of the following month.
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
create function pg_temp.r(p_today date, p_month date default '2026-12-01', p_org uuid default pg_temp.shop()) returns text language sql as $$
  select concat_ws(' ', day_number, state) from private.br_report_rows(p_org, p_today) where month = p_month $$;

-- Month ends, in Detroit.
select pg_temp.redeem('nov', 'offer', '2026-11-30 23:30-05');
select pg_temp.redeem('first', 'offer', '2026-12-01 00:30-05');
select pg_temp.redeem('last', 'offer', '2026-12-31 23:30-05');  -- January in UTC
select pg_temp.redeem('jan', 'offer', '2027-01-01 00:30-05');
select pg_temp.redeem(null, 'offer', '2026-12-10 12:00-05', 'confirmed', true);  -- demo
select pg_temp.redeem(null, 'offer2', '2026-12-10 12:00-05');

select is(pg_temp.r('2026-12-31'), null, 'no report before the month has ended');
select is(pg_temp.r('2027-01-01'), '0 open', 'the report opens on the 1st, day 0');
select is((select redemption_count from private.br_report_rows(pg_temp.shop(), '2027-01-01') where month = '2026-12-01'), 2,
  'December holds its first and last half hour, without November, January or demo rows');
select is((select next_due_on from private.br_report_rows(pg_temp.shop(), '2027-01-01') where month = '2026-12-01'), '2027-01-08'::date,
  'the first thing due is day 7');
select is((select count(*)::integer from private.br_report_rows(pg_temp.shop(), '2027-03-01') where month < '2026-12-01'), 0,
  'months before December 2026 are not reported');

-- Days 0 to 46.
select private.br_run_clock('2027-01-01');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due'), '1:0', 'day 0: the due notice');
select private.br_run_clock('2027-01-07');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due'), '1:0', 'day 6: nothing new');
select private.br_run_clock('2027-01-08');
select private.br_run_clock('2027-01-08');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due'), '2:0,7', 'day 7: one reminder, however often the clock runs');
select private.br_run_clock('2027-01-14');
select is(pg_temp.events(pg_temp.shop(), 'warning_due'), '0', 'day 13: no warning yet');
select is(pg_temp.r('2027-01-14'), '13 open', 'day 13: still open');
select is(pg_temp.r('2027-01-15'), '14 warning_due', 'day 14: late warning due');
select private.br_run_clock('2027-01-15');
select private.br_run_clock('2027-01-21');
select is(pg_temp.events(pg_temp.shop(), 'warning_due'), '1:14', 'the warning is recorded once');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due'), '2:0,7', 'day 20: no new reminder');
select private.br_run_clock('2027-01-22');
select is(pg_temp.events(pg_temp.shop(), 'reminder_due'), '3:0,7,21', 'day 21: the final reminder');
select is(pg_temp.r('2027-01-30'), '29 warning_due', 'day 29: not officially late');
select is(pg_temp.r('2027-01-31'), '30 late', 'day 30: officially late');
select is(pg_temp.events(pg_temp.shop(), 'warning_delivered'), '0', 'recording it as due does not mark it delivered');
select private.br_run_clock('2027-02-06');
select is(pg_temp.events(pg_temp.shop(), 'late_notice_due'), '0', 'day 36: no late notice yet');
select private.br_run_clock('2027-02-07');
select private.br_run_clock('2027-02-15');
select is(pg_temp.events(pg_temp.shop(), 'late_notice_due'), '1:37', 'day 37: the first late notice, once');
select is((select next_due_on from private.br_report_rows(pg_temp.shop(), '2027-02-07') where month = '2026-12-01'), '2027-02-16'::date,
  'the next thing due is day 46');
select private.br_run_clock('2027-02-16');
select private.br_run_clock('2027-03-20');
select is(pg_temp.events(pg_temp.shop(), 'late_notice_due'), '2:37,46', 'day 46: the official late notice, once');
select is(pg_temp.r('2027-02-16'), '46 late', 'day 46: late, and nothing more');
select is(pg_temp.r('2027-03-20'), '78 late', 'it stays late');
select is((select next_due_on from private.br_report_rows(pg_temp.shop(), '2027-02-16') where month = '2026-12-01'), null, 'nothing falls due after day 46');

-- A late report never suspends the business, even after a delivered warning.
select pg_temp.delivered(pg_temp.shop());
select private.br_run_clock('2027-03-21');
select is(pg_temp.r('2027-03-21'), '79 late', 'a delivered warning changes nothing');
select is((select status from public.organizations where id = pg_temp.shop()), 'active', 'the business stays active');
select is((select status from public.offers where id = pg_temp.id('offer')), 'active', 'and its offer keeps running');
select throws_ok($$insert into public.business_report_events(organization_id, month, kind) values (pg_temp.shop(), '2026-12-01', 'suspended')$$,
  '23514', null, 'a suspension for a late report cannot be recorded');
-- One test transaction cannot race itself, so this checks the two guards: the
-- shared lock and the one-row-per-step index.
select ok(pg_get_functiondef(f::regprocedure) ~ 'pg_advisory_xact_lock', f || ' takes the report lock')
  from unnest(array['private.br_run_clock(date)', 'public.submit_business_month_report(uuid,date)']) f;
select throws_ok($$insert into public.business_report_events(organization_id, month, kind, step_day) values (pg_temp.shop(), '2026-12-01', 'late_notice_due', 46)$$,
  '23505', null, 'a second notice row for the same step is refused');

-- A late first run records only the newest step. February is a short month and
-- the clocks change on 2027-03-14.
select pg_temp.redeem('feb', 'offer2', '2027-02-28 23:30-05');
select is(pg_temp.r('2027-03-01', '2027-02-01', pg_temp.other()), '0 open', 'February opens on March 1');
select private.br_run_clock('2027-03-30');
select is(pg_temp.events(pg_temp.other(), 'reminder_due', '2027-02-01'), '1:21', 'a late run records only the newest reminder');
select is(pg_temp.r('2027-03-31', '2027-02-01', pg_temp.other()), '30 late', 'day 30 after the clock change');
select is(pg_temp.r('2027-04-16', '2027-02-01', pg_temp.other()), '46 late', 'day 46 after the clock change');
select pg_temp.redeem('mar', 'offer2', '2027-03-15 12:00-04');
select private.br_run_clock('2027-05-03');  -- day 32 of the March report
select is(pg_temp.events(pg_temp.other(), 'reminder_due', '2027-03-01'), '1:21', 'a first run after day 30 records the final reminder');
select is(split_part(pg_temp.events(pg_temp.other(), 'warning_due', '2027-03-01'), ':', 1), '1', 'and the late warning');
select private.br_run_clock('2027-05-17');  -- day 46 of the March report
select is(pg_temp.events(pg_temp.other(), 'late_notice_due', '2027-03-01'), '1:46', 'a first late run on day 46 records only the official notice');

select * from finish();
rollback;

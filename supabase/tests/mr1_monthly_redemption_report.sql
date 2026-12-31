-- MR-1 (#607): monthly redemption counts and the reversal cutoff.
-- Synthetic data only; everything is rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06, counter
-- staff (member) 10..07, another shop's owner 10..03.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3a010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'MR1 Shop', 'active', false),
  ('3a010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'MR1 Other', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3a010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('3a010000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('3a010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select g, 'people', 'active', u, u from (values
  ('3a010000-0000-4000-8000-000000000001'::uuid, '10000000-0000-0000-0000-000000000006'::uuid),
  ('3a010000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003')) x(g, u);
create temp table t(k text primary key, id uuid);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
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
-- A redemption confirmed at p_at and, when given, reversed at p_reversed.
create function pg_temp.redeem(p_offer text, p_at timestamptz, p_reversed timestamptz default null, p_demo boolean default false)
returns uuid language plpgsql as $$
declare rid uuid;
begin
  insert into public.redemptions(offer_id, offer_version_id, guardian_id, partner_organization_id, status, confirmed_at, confirmed_by, is_demo)
  select o.id, o.current_version_id, '10000000-0000-0000-0000-000000000001', o.organization_id,
         case when p_reversed is null then 'confirmed' else 'reversed' end, p_at, '10000000-0000-0000-0000-000000000006', p_demo
  from public.offers o where o.id = pg_temp.id(p_offer) returning id into rid;
  if p_reversed is not null then
    insert into public.redemption_events(redemption_id, event_type, actor_id, reason, created_at)
    values (rid, 'reversed', '10000000-0000-0000-0000-000000000006', 'QA', p_reversed);
  end if;
  return rid;
end $$;
create function pg_temp.line(p_month date, p_all boolean default false) returns text language sql as $$
  select string_agg(concat_ws(' ', business_name, confirmed_count, reversed_count, correction_count, net_count), '; ' order by business_name)
  from public.monthly_redemption_report(p_month, p_all) where business_name like 'MR1%' $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('offer', '3a010000-0000-4000-8000-000000000001');
select pg_temp.act(3);
select pg_temp.publish('other', '3a010000-0000-4000-8000-000000000002');

-- March 2026: the worked example. 30 used, 2 reversed in time, 28 count.
set local role postgres;
select pg_temp.redeem('offer', '2026-03-10 12:00-04') from generate_series(1, 26);
select pg_temp.redeem('offer', '2026-03-01 00:30-05');                              -- first half hour of March in Detroit
select pg_temp.redeem('offer', '2026-03-31 23:30-04');                              -- April in UTC, still March in Detroit
select pg_temp.redeem('offer', '2026-03-20 12:00-04', '2026-03-20 12:05-04');       -- same day
select pg_temp.redeem('offer', '2026-03-28 12:00-04', '2026-04-05 23:59-04');       -- last minute before the cutoff
select pg_temp.redeem('offer', '2026-03-15 12:00-04', null, true);                  -- demo
select pg_temp.redeem('other', '2026-03-10 12:00-04');

set local role authenticated;
select pg_temp.act(6);
select is(pg_temp.line('2026-03-01'), 'MR1 Shop 30 2 0 28', '30 used and 2 reversed leaves 28; demo and other shops are left out');
select is(pg_temp.line('2026-03-17'), 'MR1 Shop 30 2 0 28', 'any day of the month gives the same month');
select is(pg_temp.line('2026-02-01'), 'MR1 Shop 0 0 0 0', 'the month starts at midnight in Detroit, and an empty month is a zero row');
select is(pg_temp.line('2026-04-01'), 'MR1 Shop 0 0 0 0', 'a reversal made in time is not counted again in the next month');
select is((select closes_on || ' ' || is_closed from public.monthly_redemption_report('2026-03-01') where business_name = 'MR1 Shop'),
  '2026-04-05 true', 'the month closed after April 5');
select is((select is_closed from public.monthly_redemption_report((now() at time zone 'America/Detroit')::date) where business_name = 'MR1 Shop'),
  false, 'the current month is still open');
select throws_ok($$select * from public.monthly_redemption_report('2026-03-01', true)$$, '42501', 'Platform administrator required', 'a shop cannot ask for every shop');
select throws_ok($$select * from public.monthly_redemption_report(null)$$, '22023', 'Choose a month', 'a month is required');
select throws_ok($$select * from public.admin_month_redemptions('3a010000-0000-4000-8000-000000000001', '2026-03-01')$$,
  '42501', 'Platform administrator required', 'a shop cannot use the administrator list');
select pg_temp.act(7);
select is(pg_temp.line('2026-03-01'), null, 'counter staff get no report');
select pg_temp.act(3);
select is(pg_temp.line('2026-03-01'), 'MR1 Other 1 0 0 1', 'another shop sees only its own');
select pg_temp.act(5);
select is(pg_temp.line('2026-03-01', true), 'MR1 Other 1 0 0 1; MR1 Shop 30 2 0 28', 'an administrator sees every shop');
select is(pg_temp.line('2026-02-01', true), null, 'shops without activity are left out of the administrator report');
select is((select count(*)::integer from public.admin_month_redemptions('3a010000-0000-4000-8000-000000000001', '2026-03-01')), 30,
  'the administrator list matches the confirmed count');
select ok(pg_get_function_result('public.monthly_redemption_report(date,boolean)'::regprocedure) !~* 'guardian|pet'
  and pg_get_function_result('public.admin_month_redemptions(uuid,date)'::regprocedure) !~* 'guardian|pet', 'no Guardian or pet is named');
select ok(not has_function_privilege('anon', 'public.monthly_redemption_report(date,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.admin_month_redemptions(uuid,date)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.business_redemptions(integer)', 'EXECUTE'), 'signed-out callers get nothing');

-- The cutoff itself, across a year end and a clock change.
set local role postgres;
select is(private.redemption_month_close('2026-12-31 23:30-05'), '2027-01-06 00:00-05'::timestamptz, 'December closes at midnight after January 5');
select is(private.redemption_month_close('2026-02-10 12:00-05'), '2026-03-06 00:00-05'::timestamptz, 'February closes after March 5');
select is(private.redemption_month_close('2026-10-31 23:30-04'), '2026-11-06 00:00-05'::timestamptz, 'the clock change keeps Detroit midnight');
-- A shop can reverse for 30 days after the day of the redemption (#607).
select is(private.redemption_reversal_deadline('2026-12-01 00:10-05'), '2027-01-01 00:00-05'::timestamptz, 'December 1 can be reversed through December 31');
select is(private.redemption_reversal_deadline('2026-01-31 23:50-05'), '2026-03-03 00:00-05'::timestamptz, 'January 31 can be reversed through March 2');
select is(private.redemption_reversal_deadline('2026-10-20 12:00-04'), '2026-11-20 00:00-05'::timestamptz, 'the clock change keeps Detroit midnight for reversals too');

-- Reversing.
insert into t select 'old', pg_temp.redeem('offer', '2026-03-05 12:00-05');
insert into t select 'new', pg_temp.redeem('offer', now());
insert into t select 'day30', pg_temp.redeem('offer', (((now() at time zone 'America/Detroit')::date - 30)::timestamp + interval '10 minutes') at time zone 'America/Detroit');
insert into t select 'day31', pg_temp.redeem('offer', (((now() at time zone 'America/Detroit')::date - 31)::timestamp + interval '23 hours') at time zone 'America/Detroit');
set local role authenticated;
select pg_temp.act(6);
select is((select can_reverse || ' ' || reversible_through from public.business_redemptions(100) where redemption_id = pg_temp.id('old')),
  'false 2026-04-04', 'the shop list says the time has passed');
select ok((select can_reverse from public.business_redemptions(100) where redemption_id = pg_temp.id('new')), 'and that a new one can be reversed');
select ok((select can_reverse from public.business_redemptions(100) where redemption_id = pg_temp.id('day30')), 'as can one from 30 days ago');
select is((select can_reverse from public.business_redemptions(100) where redemption_id = pg_temp.id('day31')), false, 'but not one from 31 days ago');
select throws_ok($$select public.reverse_redemption(pg_temp.id('day31'), 'Full refund')$$, '23514', 'The time to reverse this redemption has passed',
  'day 31 is refused');
set local role postgres;
delete from public.redemption_events where redemption_id in (pg_temp.id('day30'), pg_temp.id('day31'));
delete from public.redemptions where id in (pg_temp.id('day30'), pg_temp.id('day31'));
set local role authenticated;
select throws_ok($$select public.reverse_redemption(pg_temp.id('old'), 'Full refund')$$, '23514', 'The time to reverse this redemption has passed',
  'the shop cannot reverse after 30 days');
select lives_ok($$select public.reverse_redemption(pg_temp.id('new'), 'Full refund')$$, 'the shop reverses within 30 days');
select pg_temp.act(5);
select throws_ok($$select public.reverse_redemption(pg_temp.id('old'), ' ')$$, '22023', 'Give a reason of 3 to 300 characters', 'an administrator also needs a reason');
select lives_ok($$select public.reverse_redemption(pg_temp.id('old'), 'Full refund, shop called')$$, 'an administrator reverses after the cutoff');
select is(pg_temp.line('2026-03-01', true), 'MR1 Other 1 0 0 1; MR1 Shop 31 2 0 29', 'the closed month does not change');
select is(pg_temp.line((now() at time zone 'America/Detroit')::date, true), 'MR1 Shop 1 1 1 -1', 'the late reversal is a correction in this month');
set local role postgres;
select is((select context->>'after_cutoff' from private.audit_events where action = 'redemption.reverse' and target_id = pg_temp.id('old')), 'true',
  'the audit row says it was after the cutoff');

select * from finish();
rollback;

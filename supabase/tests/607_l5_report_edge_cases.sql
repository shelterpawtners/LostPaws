-- L5 (#607): reversed-only months, redemptions already in dispute, and a month whose suspension was lifted.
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

select pg_temp.redeem('a','offer','2026-12-05 12:00-05');
select pg_temp.redeem('x','offer2','2026-12-09 12:00-05','reversed');
select pg_temp.redeem('d','offer','2027-01-31 23:30-05','disputed');
select pg_temp.delivered(pg_temp.shop());
select pg_temp.delivered(pg_temp.other());
select pg_temp.today('2027-02-16');
select private.br_run_clock('2027-02-16');
select is(pg_temp.events(pg_temp.other(),'suspended'),'0','C: month with only reversed redemptions must not suspend the business');
select pg_temp.act(6);
select is(pg_temp.line('d','2027-01-01'),'- f - f','D: redemption already in disputed status should not count');
set local role authenticated;
select pg_temp.act(5);
select public.platform_lift_business_suspension(pg_temp.shop(),'2026-12-01','ok');
select pg_temp.act(6);
select isnt((select state from public.business_month_reports(pg_temp.shop()) where month='2026-12-01'),'suspension_pending','A: after admin lift the business must not see suspension pending');
set local role postgres;
select ok(not has_table_privilege('service_role','public.business_report_events','TRUNCATE'),'E: service_role cannot truncate history');
select * from finish();
rollback;

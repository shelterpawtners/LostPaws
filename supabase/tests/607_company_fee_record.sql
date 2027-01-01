-- #607: the platform fee record. Synthetic data; all rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('60789000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Fee Shop', 'active', false),
  ('60789000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Fee Demo', 'active', true);
insert into public.organization_memberships(organization_id, user_id, role, status)
select ('60789000-0000-4000-8000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000006', 'owner', 'active' from generate_series(1, 2) n;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select ('60789000-0000-4000-8000-00000000000' || n)::uuid, 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from generate_series(1, 2) n;

create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.offer(p_k text, p_org integer) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  insert into t(k, id) select x.k, x.id from (
    select offer_id, offer_version_id from public.create_structured_offer(('60789000-0000-4000-8000-00000000000' || p_org)::uuid, 'pets', jsonb_build_object(
      'title', 'Reward', 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'R', 'open_ended', true, 'standard_price_minor', 5000,
      'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
        'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))))) o
  cross join lateral (values (p_k, o.offer_id), (p_k || '_v', o.offer_version_id)) x(k, id);
  v := pg_temp.id(p_k || '_v');
  select draft_revision into r from public.offer_versions where id = v;
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
create function pg_temp.use(p_claim text, p_offer text) returns void language plpgsql as $$
begin
  perform pg_temp.act(1);
  insert into t select p_claim, claim_id, redeem_code from public.claim_structured_offer(pg_temp.id(p_offer), pg_temp.id('pet'));
  perform pg_temp.act(6);
  perform * from public.validate_redemption_code((select code from t where k = p_claim));
  insert into t(k, id) select p_claim || '_used', public.confirm_redemption((select code from t where k = p_claim));
end $$;
create function pg_temp.entries(p_claim text) returns text language sql security definer as $$
  select string_agg(entry_kind || ' ' || amount_minor, ', ' order by entry_kind)
  from private.company_fee_entries where redemption_id = pg_temp.id(p_claim || '_used') $$;
create function pg_temp.report() returns text language sql as $$
  select string_agg(charge_count || ' ' || charged_minor || ' ' || credit_count || ' ' || credited_minor || ' ' || net_minor, '; ')
  from public.company_fee_report((now() at time zone 'America/Detroit')::date)
  where organization_id = '60789000-0000-4000-8000-000000000001' $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into t(k, id) values ('pet', gen_random_uuid());
insert into public.pets(id, created_by, name, species) values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'Fee', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding');

set local role authenticated;
select pg_temp.act(6);
select pg_temp.offer('one', 1);
select pg_temp.offer('two', 1);
select pg_temp.offer('demo', 2);

select pg_temp.use('a', 'one');
select is(pg_temp.entries('a'), 'charge 100', 'a confirmed redemption records the fee once');

select pg_temp.use('d', 'demo');
select is(pg_temp.entries('d'), null, 'a demo business is never charged');

-- A new rate applies from its start and leaves earlier records alone.
set local role postgres;
insert into private.company_fee_rates(amount_minor, starts_at, reason) values (200, now() - interval '1 second', 'pgTAP');
set local role authenticated;
select pg_temp.use('b', 'two');
select is(pg_temp.entries('b'), 'charge 200', 'the rate in force at redemption applies');
select is(pg_temp.entries('a'), 'charge 100', 'an earlier charge keeps its amount');

select pg_temp.act(6);
select public.reverse_redemption(pg_temp.id('a_used'), 'QA test');
select is(pg_temp.entries('a'), 'charge 100, credit -100', 'a reversal adds a matching credit');

select pg_temp.act(5);
select is(pg_temp.report(), '2 300 1 100 200', 'the administrator sees the month per business');
select pg_temp.act(6);
select throws_ok($$select * from public.company_fee_report(current_date)$$, '42501', null, 'a business cannot run the report');
select throws_ok($$select * from private.company_fee_entries$$, '42501', null, 'no signed-in user reads the records directly');
set local role anon;
select throws_ok($$select * from public.company_fee_report(current_date)$$, '42501', null, 'signed-out visitors cannot run the report');

set local role postgres;
select throws_ok($$update private.company_fee_entries set amount_minor = 0$$, null, null, 'records cannot be changed');
select throws_ok($$delete from private.company_fee_entries$$, null, null, 'records cannot be deleted');

select * from finish();
rollback;

-- #607 (D-059 rows 9 and 16): a Guardian sees which open codes cannot be used
-- now, and why. Synthetic data; all rolled back.
-- Personas (seed): Guardians 10..01 and 10..02, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('4b160000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Pause Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('4b160000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('4b160000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
create function pg_temp.publish(p_k text) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('4b160000-0000-4000-8000-000000000001', 'people',
    '{"title":"Dinner","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
      "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t select p_k, offer_id from public.offer_versions where id = v;
end $$;
-- A pledge of $10 for each reward, at most $25 a month, for one offer or all.
create function pg_temp.pledge(p_k text, p_offer text) returns void language sql as $$
  insert into t select p_k, public.create_partner_giveback_commitment('4b160000-0000-4000-8000-000000000001', jsonb_strip_nulls(jsonb_build_object(
    'donation_recipient_id', pg_temp.id('shelter'), 'offer_id', pg_temp.id(p_offer), 'amount_minor', '1000', 'monthly_cap_minor', '2500',
    'starts_on', pg_temp.today(), 'ends_on', pg_temp.today() + 90))) $$;
create function pg_temp.claim(p_k text, p_offer text) returns void language sql as $$
  insert into t select p_k, claim_id, redeem_code from public.claim_structured_offer(pg_temp.id(p_offer)) $$;
create function pg_temp.use(p_k text, p_claim text) returns void language plpgsql as $$
begin
  perform * from public.validate_redemption_code((select code from t where k = p_claim));
  insert into t select p_k, public.confirm_redemption((select code from t where k = p_claim));
end $$;
create function pg_temp.budget(p_pledge text) returns text language sql as $$
  select concat_ws(' ', used_minor, remaining_minor, budget_state)
  from public.partner_giveback_pledges('4b160000-0000-4000-8000-000000000001') where commitment_id = pg_temp.id(p_pledge) $$;
create function pg_temp.pledged(p_redemption text) returns text language sql security definer as $$
  select string_agg(amount_minor || ' ' || status, ',') from public.donation_intents where redemption_id = pg_temp.id(p_redemption) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('a');
select pg_temp.publish('b');
select pg_temp.act(5);
insert into t select 'shelter', public.record_giveback_recipient(null, '{"public_name":"Pause Shelter Fund","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');


set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP: on');
set local role authenticated;
select pg_temp.act(6);
select pg_temp.pledge('pledge_a', 'a');
select pg_temp.pledge('pledge_b', 'b');
select public.set_partner_contribution_commitment_state(pg_temp.id(k), 'active', 'QA') from unnest(array['pledge_a', 'pledge_b']) k;
select pg_temp.act(1);
select pg_temp.claim(k, 'a') from unnest(array['one', 'two', 'three']) k;
select pg_temp.claim('other', 'b');
select is((select count(*)::int from public.my_paused_claims()), 0, 'nothing is shown while the codes work');

select pg_temp.act(6);
select pg_temp.use('one_used', 'one');
select pg_temp.use('two_used', 'two');
select pg_temp.act(1);
select results_eq($$select claim_id, reason, business_name from public.my_paused_claims()$$,
  $$values (pg_temp.id('three'), 'pledge_budget'::text, 'Pause Shop'::text)$$, 'an empty pledge budget names the open code, not the used ones or another offer');
set local role postgres;
update public.offer_claims set expires_at = now() + interval '60 days' where id = pg_temp.id('three');
set local role authenticated;
select is((select works_again_on from public.my_paused_claims()),
  (date_trunc('month', now() at time zone 'America/Detroit') + interval '1 month')::date, 'it works again on the 1st');
set local role postgres;
update public.offer_claims set expires_at = now() + interval '1 second' where id = pg_temp.id('three');
set local role authenticated;
select is((select works_again_on from public.my_paused_claims()), null, 'no date is promised when the code expires first');
set local role postgres;
update public.offer_claims set expires_at = now() + interval '60 days' where id = pg_temp.id('three');
set local role authenticated;

select pg_temp.act(5);
select public.platform_set_organization_status('4b160000-0000-4000-8000-000000000001', 'suspend', 'Private note for the business');
select pg_temp.act(1);
select results_eq($$select distinct reason from public.my_paused_claims()$$, $$values ('business_paused'::text)$$, 'a suspended business comes first');
select is((select count(*)::int from public.my_paused_claims()), 2, 'and covers every open code from it');
select is((select count(*)::int from public.my_paused_claims() m where m::text ilike '%private note%'), 0, 'the written reason is not shown');
select pg_temp.act(2);
select is((select count(*)::int from public.my_paused_claims()), 0, 'another Guardian sees none of it');
select pg_temp.act(5);
select public.platform_set_organization_status('4b160000-0000-4000-8000-000000000001', 'reinstate', 'Sorted out');
select pg_temp.act(1);
select is((select count(*)::int from public.my_paused_claims()), 1, 'reinstating clears it by itself');
set local role postgres;
update public.offer_claims set expires_at = now() - interval '1 second' where id = pg_temp.id('three');
set local role authenticated;
select is((select count(*)::int from public.my_paused_claims()), 0, 'an expired code is not shown');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.my_paused_claims()$$, '42501', null, 'a session is required');
set local role anon;
select throws_ok($$select * from public.my_paused_claims()$$, '42501', null, 'signed-out visitors cannot call it');

select * from finish();
rollback;

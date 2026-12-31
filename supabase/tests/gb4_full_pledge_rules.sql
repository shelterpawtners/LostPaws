-- GB-4 (#583, #607): the pledge switch, D-055 full pledges against a budget of redemptions,
-- monthly statements and D-056 paid pledges. Synthetic data; all rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('4b040000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'GB4 Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('4b040000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('4b040000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
create function pg_temp.publish(p_k text) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('4b040000-0000-4000-8000-000000000001', 'people',
    '{"title":"Dinner","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
      "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t select p_k, offer_id from public.offer_versions where id = v;
end $$;
-- A pledge of $10 for each reward, at most $25 a month, for one offer or all.
create function pg_temp.pledge(p_k text, p_offer text) returns void language sql as $$
  insert into t select p_k, public.create_partner_giveback_commitment('4b040000-0000-4000-8000-000000000001', jsonb_strip_nulls(jsonb_build_object(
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
  from public.partner_giveback_pledges('4b040000-0000-4000-8000-000000000001') where commitment_id = pg_temp.id(p_pledge) $$;
create function pg_temp.pledged(p_redemption text) returns text language sql security definer as $$
  select string_agg(amount_minor || ' ' || status, ',') from public.donation_intents where redemption_id = pg_temp.id(p_redemption) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('a');
select pg_temp.publish('b');
select pg_temp.act(5);
insert into t select 'shelter', public.record_giveback_recipient(null, '{"public_name":"GB4 Shelter Fund","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');

-- The switch is off by default --------------------------------------------------------------------
set local role postgres;
select is((select count(*)::integer from private.giveback_pledge_switch), 0, 'a fresh database has no approval row');
select is(private.giveback_pledges_open(), false, 'so pledges are off');
set local role authenticated;
select pg_temp.act(6);
select throws_ok($$select pg_temp.pledge('x', 'a')$$, '23514', 'Shelter pledges are not open yet', 'no pledge can be created');
select throws_ok($$select public.create_partner_contribution_commitment('4b040000-0000-4000-8000-000000000001',
  '{"commitment_kind":"fixed_per_redemption","amount_minor":"500","currency_code":"USD"}')$$, '23514', 'Shelter pledges are not open yet', 'nor through the older command');
select throws_ok($$select * from private.giveback_pledge_switch$$, '42501', null, 'a business cannot reach the switch');
select pg_temp.act(1);
select lives_ok($$select pg_temp.claim('off', 'a')$$, 'claims work as usual');
select pg_temp.act(6);
select lives_ok($$select pg_temp.use('off_used', 'off')$$, 'redemptions work as usual');
select is(pg_temp.pledged('off_used'), null, 'and pledge nothing');

set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP: on');
select throws_ok($$update private.giveback_pledge_switch set pledges_open = false$$, 'P0001', 'Record is append-only', 'the switch history cannot be edited');
set local role authenticated;
select pg_temp.act(6);
select pg_temp.pledge('pledge_a', 'a');
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (false, 'pgTAP: off again');
set local role authenticated;
select throws_ok($$select public.set_partner_contribution_commitment_state(pg_temp.id('pledge_a'), 'active', 'QA')$$, '23514', 'Shelter pledges are not open yet',
  'a draft cannot be activated while pledges are off');
select lives_ok($$select public.set_partner_contribution_commitment_state(pg_temp.id('pledge_a'), 'paused', 'QA')$$, 'but it can be paused');
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP: on again');
set local role authenticated;
select is(public.set_partner_contribution_commitment_state(pg_temp.id('pledge_a'), 'active', 'QA'), 'active', 'approved pledges can be activated');

-- D-055 and #607: the budget counts redemptions, and a used code records a full pledge -------------
select is(pg_temp.budget('pledge_a'), '0 2500 open', 'the whole budget is free');
select pg_temp.act(1);
select pg_temp.claim(k, 'a') from unnest(array['one', 'two', 'three']) k;
select pg_temp.act(6);
select is(pg_temp.budget('pledge_a'), '0 2500 open', 'three claimed codes hold none of it');
select pg_temp.use('one_used', 'one');
select is(pg_temp.pledged('one_used'), '1000 accrued', 'a used code records its full pledge');
select is(pg_temp.budget('pledge_a'), '1000 1500 open', 'and uses the budget');
select pg_temp.use('two_used', 'two');
select is(pg_temp.budget('pledge_a'), '2000 500 paused', 'with $5 left, the offer pauses');
select throws_ok($$select * from public.validate_redemption_code((select code from t where k = 'three'))$$, '23514',
  'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.', 'the third code is refused at the check');
-- A redemption that got past the check in another way is refused as a whole.
set local role postgres;
create function pg_temp.direct() returns void language sql as $$
  insert into public.redemptions(claim_id, offer_id, offer_version_id, guardian_id, partner_organization_id, status, confirmed_at, confirmed_by)
  select c.id, c.offer_id, c.offer_version_id, c.guardian_id, '4b040000-0000-4000-8000-000000000001', 'confirmed', now(), '10000000-0000-0000-0000-000000000006'
  from public.offer_claims c where c.id = pg_temp.id('three') $$;
select throws_ok($$select pg_temp.direct()$$, '23514', 'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.', 'the record of the redemption refuses it too, so none exists without its pledge');
set local role authenticated;
select pg_temp.act(1);
select throws_ok($$select pg_temp.claim('four', 'a')$$, '23514', 'Offer paused: this month''s shelter pledge budget is used up', 'new claims stop');
select results_eq($$select claimable, limit_reached from public.preview_offer_claim(pg_temp.id('a'))$$,
  $$values (false, 'pledge_budget'::text)$$, 'the preview says why');
select throws_ok($$select * from public.preview_offer_claim(pg_temp.id('b'))$$, '23514', 'Offer is not claimable', 'an offer without a pledge gives out no codes');

-- The pledge is the one in force when the code is used, else the one it was given out with.
select pg_temp.act(6);
select is(public.set_partner_contribution_commitment_state(pg_temp.id('pledge_a'), 'ended', 'QA'), 'ended', 'the business ends the pledge');
select throws_ok($$select pg_temp.use('three_used', 'three')$$, '23514', 'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.', 'which never frees a code from its pledge: the code still waits for budget');

-- One business-wide budget shared by two offers; a reversal in the same month gives its share back.
select pg_temp.pledge('wide', null);
select public.set_partner_contribution_commitment_state(pg_temp.id('wide'), 'active', 'QA');
select pg_temp.act(1);
select pg_temp.claim('wide_a', 'a');
select pg_temp.claim('wide_b', 'b');
select pg_temp.claim('wide_c', 'b');
select pg_temp.act(6);
select pg_temp.use('wide_a_used', 'wide_a');
select pg_temp.use('wide_b_used', 'wide_b');
select throws_ok($$select pg_temp.use('x', 'wide_c')$$, '23514', 'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.', 'offers share a business-wide budget');
select public.reverse_redemption(pg_temp.id('wide_b_used'), 'Rang up twice');
select is(pg_temp.budget('wide'), '1000 1500 open', 'a reversal this month frees its share');

-- A suspended recipient gets nothing new.
select pg_temp.act(5);
select public.record_giveback_recipient(pg_temp.id('shelter'), '{"public_name":"GB4 Shelter Fund","ein":"38-0000000","eligibility_status":"suspended",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
select pg_temp.act(6);
select pg_temp.use('wide_c_used', 'wide_c');
select is(pg_temp.pledged('wide_c_used'), null, 'a suspended recipient receives no pledge');
select pg_temp.act(5);
select public.record_giveback_recipient(pg_temp.id('shelter'), '{"public_name":"GB4 Shelter Fund","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
select pg_temp.act(6);

-- D-056 -------------------------------------------------------------------------------------------
-- Three pledges of $10 so far: one_used, two_used and wide_a_used. Two are paid.
create function pg_temp.statement() returns text language sql as $$
  select concat_ws(' ', settlement_status, statement_minor, outstanding_minor)
  from public.partner_giveback_statement('4b040000-0000-4000-8000-000000000001', pg_temp.today()) $$;
select is(pg_temp.statement(), 'due 3000 3000', 'three pledges are due');
insert into t select 'payment', public.record_giveback_payment('4b040000-0000-4000-8000-000000000001', jsonb_build_object(
  'donation_recipient_id', pg_temp.id('shelter'), 'statement_month', date_trunc('month', pg_temp.today())::date, 'amount_minor', '2000',
  'paid_on', pg_temp.today(), 'evidence_reference', 'QA receipt'));
-- All were confirmed in this one transaction, so the ids decide which two came first.
create temp table o as select null::text k, null::uuid id, 0 n where false;
grant all on o to authenticated;
set local role postgres;
insert into o select t.k, t.id, row_number() over (order by di.id) from public.donation_intents di join t on t.id = di.redemption_id
  where t.k in ('one_used', 'two_used', 'wide_a_used');
set local role authenticated;
select lives_ok($$select public.reverse_redemption((select id from o where n = 1), 'Full refund')$$, 'a redemption with a paid pledge can be reversed');
select is(pg_temp.pledged((select k from o where n = 1)), '1000 accrued', 'the shelter keeps the paid pledge');
select results_eq($$select r.status, e.reason from public.redemptions r join public.redemption_events e on e.redemption_id = r.id and e.event_type = 'reversed'
  where r.id = (select id from o where n = 1)$$, $$values ('reversed'::text, 'Full refund'::text)$$, 'the reversal and its reason are recorded');
select is(pg_temp.statement(), 'due 3000 1000', 'and the statement does not change');
select lives_ok($$select public.reverse_redemption((select id from o where n = 3), 'Full refund')$$, 'a redemption with an unpaid pledge can be reversed');
select is(pg_temp.pledged((select k from o where n = 3)), '1000 cancelled', 'its pledge is cancelled');
select is(pg_temp.statement(), 'due 2000 0', 'and comes off the statement');
set local role postgres;
select is((select count(*)::integer from private.audit_events a join public.donation_intents di on di.id = a.target_id
  where a.action = 'partner_contribution.kept_after_refund' and di.redemption_id = (select id from o where n = 1)), 1, 'keeping a pledge is audited');
select ok(not exists(select 1 from public.donation_intents di join public.partner_contribution_commitments c on c.id = di.commitment_id
  where c.partner_organization_id = '4b040000-0000-4000-8000-000000000001' and di.amount_minor <> c.amount_minor), 'no partial pledge exists');

-- 80 percent of the budget, and the $1 minimum.
set local role authenticated;
select public.set_partner_contribution_commitment_state(pg_temp.id('wide'), 'ended', 'QA');
create function pg_temp.dollar(p_amount text) returns uuid language sql as $$ select public.create_partner_giveback_commitment('4b040000-0000-4000-8000-000000000001',
  jsonb_build_object('donation_recipient_id', pg_temp.id('shelter'), 'amount_minor', p_amount, 'monthly_cap_minor', '500', 'starts_on', pg_temp.today(),
    'ends_on', pg_temp.today() + 90)) $$;
select throws_ok($$select pg_temp.dollar('99')$$, '23514', 'The smallest pledge is $1 for each redeemed reward', '99 cents is refused');
insert into t select 'big', pg_temp.dollar('100');
select public.set_partner_contribution_commitment_state(pg_temp.id('big'), 'active', 'QA');
select pg_temp.act(1);
select pg_temp.claim('w' || n, 'a') from generate_series(1, 5) n;
select pg_temp.act(6);
select pg_temp.use('w' || n || '_used', 'w' || n) from generate_series(1, 3) n;
select is(pg_temp.budget('big'), '300 200 open', 'no warning at 60 percent');
select pg_temp.use('w4_used', 'w4');
select is(pg_temp.budget('big'), '400 100 warning', 'a warning at 80 percent, while one more full pledge still fits');
select lives_ok($$select pg_temp.use('w5_used', 'w5')$$, 'the exact last pledge can be used');
select is(pg_temp.budget('big'), '500 0 paused', 'then the offer pauses');
set local role postgres;
select throws_ok($$update public.partner_contribution_commitments set amount_minor = 99 where id = pg_temp.id('big')$$, '23514', null, 'the table itself refuses less than $1');
select throws_ok($$update public.donation_intents set amount_minor = 99 where redemption_id = pg_temp.id('w5_used')$$, '23514', null, 'also for a recorded pledge');

-- Deferred constraints never fire in a rolled-back test, so force them.
select lives_ok($$set constraints all immediate$$, 'every deferred check passes');

select * from finish();
rollback;

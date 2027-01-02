-- #607: the records behind a yearly giving statement. Synthetic data; all rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

set local role postgres;
-- Rolled back with the rest; lets this file give each pledge its own time.
alter table public.economic_events disable trigger economic_events_append_only;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, legal_name, status, is_demo) values
  ('607a0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Statement Shop', 'Statement Shop Inc', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status)
values ('607a0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values ('607a0000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');

create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
create function pg_temp.reward(p_k text) returns void language plpgsql as $$
declare v_code text;
begin
  perform pg_temp.act(1);
  select redeem_code into v_code from public.claim_structured_offer(pg_temp.id('offer'), pg_temp.id('pet'));
  perform pg_temp.act(6);
  perform * from public.validate_redemption_code(v_code);
  insert into t(k, id) select p_k, public.confirm_redemption(v_code);
end $$;
-- One transaction gives every pledge the same time, so spread them in the order used.
create function pg_temp.age() returns void language sql security definer as $$
  update public.economic_events e set effective_at = now() - interval '1 hour' + (right(r.k, 1)::integer * interval '1 minute')
  from public.donation_intents di join t r on r.id = di.redemption_id
  where e.id = di.economic_event_id $$;
create function pg_temp.pay(p_k text, p_amount text) returns void language plpgsql as $$
begin
  perform pg_temp.act(6);
  insert into t(k, id) select p_k, public.record_giveback_payment('607a0000-0000-4000-8000-000000000001', jsonb_build_object(
    'donation_recipient_id', pg_temp.id('charity'), 'statement_month', date_trunc('month', pg_temp.today())::date,
    'amount_minor', p_amount, 'paid_on', pg_temp.today(), 'evidence_reference', 'QA'));
end $$;
-- "pledge amount[ credit]" for each pledge a payment covered, oldest first.
create function pg_temp.covered(p_k text) returns text language sql security definer as $$
  select string_agg(r.k || ' ' || a.amount_minor || case when a.from_credit then ' credit' else '' end, ', ' order by r.k, a.from_credit desc)
  from public.partner_giveback_payment_allocations a
  join public.donation_intents di on di.id = a.donation_intent_id
  join t r on r.id = di.redemption_id
  where a.payment_id = pg_temp.id(p_k) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into t(k, id) values ('pet', gen_random_uuid());
insert into public.pets(id, created_by, name, species) values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'Giving', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding');

set local role authenticated;
select pg_temp.act(5);
insert into t(k, id) select 'charity', public.record_giveback_recipient(null, '{"public_name":"Statement Rescue","ein":"38-7000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
select pg_temp.act(6);
insert into t(k, id) select 'offer', offer_id from public.create_structured_offer('607a0000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Reward","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
    "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
do $$
declare v uuid; r integer;
begin
  select id, draft_revision into v, r from public.offer_versions where offer_id = pg_temp.id('offer');
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP');
set local role authenticated;
insert into t(k, id) select 'pledge', public.create_partner_giveback_commitment('607a0000-0000-4000-8000-000000000001', jsonb_build_object(
  'donation_recipient_id', pg_temp.id('charity'), 'amount_minor', '500', 'monthly_cap_minor', '10000', 'starts_on', pg_temp.today() - 1, 'ends_on', pg_temp.today() + 90));
select public.set_partner_contribution_commitment_state(pg_temp.id('pledge'), 'active', 'QA');

-- Business details ----------------------------------------------------------------------------------
select pg_temp.reward('r1');
select pg_temp.reward('r2');
select pg_temp.reward('r3');
select pg_temp.age();
select pg_temp.pay('p1', '700');
select results_eq($$select payer_name, payer_legal_name, recipient_name, recipient_ein, giving_provider_name
    from public.partner_giveback_payment_parties where payment_id = pg_temp.id('p1')$$,
  $$values ('Statement Shop'::text, 'Statement Shop Inc'::text, 'Statement Rescue'::text, '38-7000000'::text, 'Every.org'::text)$$,
  'a payment keeps the names and EIN as they stood');
select lives_ok($$select public.set_business_statement_details('607a0000-0000-4000-8000-000000000001',
  '{"legal_name":" Statement Shop LLC ","address_line1":"1 Main St","city":"Royal Oak","region":"mi","postal_code":"48067"}')$$, 'the owner records statement details');
select results_eq($$select legal_name, region, address_line2 from public.business_statement_details$$,
  $$values ('Statement Shop LLC'::text, 'MI'::text, null::text)$$, 'and reads them back tidied');
select throws_ok($$select public.set_business_statement_details('607a0000-0000-4000-8000-000000000001', '{"legal_name":"X Co"}')$$, '23502', null, 'an address is required');
select throws_ok($$update public.business_statement_details set city = 'Troy'$$, '42501', null, 'there is no direct write');
select pg_temp.act(1);
select throws_ok($$select public.set_business_statement_details('607a0000-0000-4000-8000-000000000001', '{}')$$, '42501', 'Not authorized', 'an outsider cannot set them');
select is_empty($$select 1 from public.business_statement_details$$, 'or read them');
select is_empty($$select 1 from public.partner_giveback_payment_parties$$, 'or see who paid');
select is_empty($$select 1 from public.partner_giveback_payment_allocations$$, 'or what it covered');

-- Coverage ------------------------------------------------------------------------------------------
set local role postgres;
select is(pg_temp.covered('p1'), 'r1 500, r2 200', 'a payment covers the oldest pledges first');
set local role authenticated;
select pg_temp.pay('p2', '800');
set local role postgres;
select is(pg_temp.covered('p2'), 'r2 300, r3 500', 'the next payment finishes the part-paid one');
select results_eq($$select payer_legal_name from public.partner_giveback_payment_parties where payment_id in (pg_temp.id('p1'), pg_temp.id('p2')) order by 1$$,
  $$values ('Statement Shop Inc'::text), ('Statement Shop LLC'::text)$$, 'a later name change leaves the earlier payment alone');

-- A part-paid pledge is reversed, so it is cancelled and its money covers the next one.
-- A fully paid pledge stays with the charity (D-056).
set local role authenticated;
select pg_temp.reward('r4');
select pg_temp.reward('r5');
select pg_temp.age();
select pg_temp.pay('p3', '700');
select pg_temp.act(6);
select public.reverse_redemption(pg_temp.id('r1'), 'Full refund');
select public.reverse_redemption(pg_temp.id('r5'), 'Full refund');
select pg_temp.reward('r6');
select pg_temp.age();
select pg_temp.pay('p4', '300');
set local role postgres;
select is(pg_temp.covered('p4'), 'r6 200 credit, r6 300', 'freed money is used first and marked');

-- A voided payment no longer covers anything.
set local role authenticated;
select pg_temp.act(5);
select public.advance_giveback_payment(pg_temp.id('p4'), 'voided', 'entered twice');
select pg_temp.pay('p5', '300');
set local role postgres;
select is(pg_temp.covered('p5'), 'r6 200 credit, r6 300', 'after a void the same pledge is covered again');

-- Yearly statements ---------------------------------------------------------------------------------
select lives_ok($$insert into public.partner_giving_statements(partner_organization_id, tax_year, donor, donation_recipient_id, total_minor, donee_legal_name, content)
  values ('607a0000-0000-4000-8000-000000000001', 2027, 'business', pg_temp.id('charity'), 1500, 'Every.org', '{}'),
         ('607a0000-0000-4000-8000-000000000001', 2027, 'company', pg_temp.id('charity'), 100, 'Statement Rescue', '{}')$$, 'a statement holds either giving model');
select throws_ok($$update public.partner_giving_statements set total_minor = 0$$, null, null, 'an issued statement cannot change');
select throws_ok($$delete from public.partner_giveback_payment_allocations$$, null, null, 'nor can coverage be removed');
set local role authenticated;
select pg_temp.act(6);
select is((select count(*)::integer from public.partner_giving_statements), 2, 'the owner reads the statements');
select throws_ok($$insert into public.partner_giving_statements(partner_organization_id, tax_year, donor, donation_recipient_id, total_minor, donee_legal_name, content)
  values ('607a0000-0000-4000-8000-000000000001', 2027, 'business', pg_temp.id('charity'), 1, 'Self', '{}')$$, '42501', null, 'nobody signed in can issue one');
select pg_temp.act(1);
select is_empty($$select 1 from public.partner_giving_statements$$, 'an outsider sees none');
set local role anon;
select throws_ok($$select 1 from public.partner_giving_statements$$, '42501', null, 'signed-out visitors have no access');

select * from finish();
rollback;

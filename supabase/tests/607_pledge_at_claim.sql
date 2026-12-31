-- #607: a code keeps the pledge that ran when it was given out. Synthetic data; all rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('60784000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R684 Shop', 'active', false),
  ('60784000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R684 Demo', 'active', true),
  ('60784000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', 'R684 Card Shelter', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status)
select ('60784000-0000-4000-8000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000006', 'owner', 'active' from generate_series(1, 2) n;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select ('60784000-0000-4000-8000-00000000000' || n)::uuid, 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from generate_series(1, 2) n;
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where status = 'active' and guardian_id = '10000000-0000-0000-0000-000000000001';

create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
create function pg_temp.pet(p_k text, p_shelter text default null, p_org uuid default null) returns void language plpgsql as $$
begin
  insert into t(k, id) values (p_k, gen_random_uuid());
  insert into public.pets(id, created_by, name, species) values (pg_temp.id(p_k), '10000000-0000-0000-0000-000000000001', p_k, 'dog');
  insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
  values (pg_temp.id(p_k), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding');
  if p_shelter is not null then
    insert into public.pet_adoption_records(pet_id, shelter_name, shelter_organization_id, first_verification_path, verified_at)
    values (pg_temp.id(p_k), p_shelter, p_org, 'administrator_evidence_review', now() - interval '1 day');
  end if;
end $$;
create function pg_temp.draft(p_k text, p_org integer default 1, p_certified integer default 2000) returns void language sql as $$
  insert into t(k, id) select x.k, x.id from (
    select offer_id, offer_version_id from public.create_structured_offer(('60784000-0000-4000-8000-00000000000' || p_org)::uuid, 'pets', jsonb_build_object(
      'title', 'Reward', 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'R', 'open_ended', true, 'standard_price_minor', 5000,
      'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
        'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', p_certified))))) o
  cross join lateral (values (p_k, o.offer_id), (p_k || '_v', o.offer_version_id)) x(k, id) $$;
create function pg_temp.publish(p_k text) returns text language plpgsql as $$
declare v uuid := pg_temp.id(p_k || '_v'); r integer; s text;
begin
  select draft_revision into r from public.offer_versions where id = v;
  perform public.acknowledge_structured_offer_terms(v, r);
  select version_status into s from public.publish_structured_offer(v, r + 1);
  return s;
end $$;
create function pg_temp.terms(p_more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('recipient_by_guardian', true, 'amount_minor', '100', 'monthly_cap_minor', '10000',
    'starts_on', pg_temp.today(), 'ends_on', pg_temp.today() + 90) || p_more $$;
create function pg_temp.pledge(p_k text, p_more jsonb default '{}') returns text language sql as $$
  select pledge_status from public.set_offer_pledge(pg_temp.id(p_k), pg_temp.terms(p_more)) $$;
create function pg_temp.listed(p_k text) returns boolean language sql as $$
  select exists(select 1 from public.public_structured_offers('60784000-0000-4000-8000-000000000001') where offer_id = pg_temp.id(p_k)) $$;
create function pg_temp.claim(p_k text, p_offer text, p_pet text) returns void language sql as $$
  insert into t select p_k, claim_id, redeem_code from public.claim_structured_offer(pg_temp.id(p_offer), pg_temp.id(p_pet)) $$;
create function pg_temp.use(p_claim text) returns void language plpgsql as $$
begin
  perform pg_temp.act(6);
  perform * from public.validate_redemption_code((select code from t where k = p_claim));
  insert into t select p_claim || '_used', public.confirm_redemption((select code from t where k = p_claim));
end $$;
create function pg_temp.pledged(p_claim text) returns text language sql security definer as $$
  select di.amount_minor || ' ' || d.public_name || ' ' || (e.metadata->>'recipient_source')
  from public.donation_intents di join public.donation_recipients d on d.id = di.recipient_id
  join public.economic_events e on e.id = di.economic_event_id where di.redemption_id = pg_temp.id(p_claim || '_used') $$;
create function pg_temp.pledges(p_k text) returns text language sql security definer as $$
  select string_agg(status || ' ' || amount_minor, ', ' order by amount_minor, status) from public.partner_contribution_commitments where offer_id = pg_temp.id(p_k) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
select pg_temp.pet('plain');

set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP');
create function pg_temp.end_pledge(p_id uuid) returns void language sql as $$
  select public.set_partner_contribution_commitment_state(p_id, 'ended', 'QA') $$;
create function pg_temp.pledge_id(p_k text, p_amount bigint) returns uuid language sql security definer as $$
  select id from public.partner_contribution_commitments where amount_minor = p_amount
    and partner_organization_id = '60784000-0000-4000-8000-000000000001' and offer_id is not distinct from pg_temp.id(p_k) $$;
create function pg_temp.recorded(p_claim text) returns bigint language sql security definer as $$
  select c.amount_minor from private.offer_claim_pledges p
  join public.partner_contribution_commitments c on c.id = p.commitment_id where p.claim_id = pg_temp.id(p_claim) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.act(5);
insert into t select 'fund', public.record_giveback_recipient(null, '{"public_name":"R684 Fund","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
select pg_temp.act(1);
select public.choose_pledge_shelter(pg_temp.id('fund'));

-- The last pledge saved with a draft offer is the one that starts --------------------------------
select pg_temp.act(6);
select pg_temp.draft('one');
select pg_temp.pledge('one', jsonb_build_object('amount_minor', n * 100)) from generate_series(1, 6) n;
select pg_temp.publish('one');
select is(pg_temp.pledges('one'), 'draft 100, draft 200, draft 300, draft 400, draft 500, active 600', 'the last pledge saved starts with the offer');

-- A pledge that ended before the code was given out ----------------------------------------------
select pg_temp.pledge('one', '{"amount_minor":"700"}');
insert into t select 'shop', public.create_partner_giveback_commitment('60784000-0000-4000-8000-000000000001', pg_temp.terms('{"amount_minor":"150"}'));
select public.set_partner_contribution_commitment_state(pg_temp.id('shop'), 'active', 'QA');
select pg_temp.end_pledge(pg_temp.pledge_id('one', 700));
select pg_temp.act(1);
select pg_temp.claim('a', 'one', 'plain');
select is(pg_temp.recorded('a'), 150::bigint, 'the code records the pledge that runs when it is given out');
select pg_temp.act(6);
select pg_temp.end_pledge(pg_temp.id('shop'));
select pg_temp.use('a');
select is(pg_temp.pledged('a'), '150 R684 Fund guardian_choice', 'and owes that one, not the offer''s own pledge that had already ended');

-- A pledge saved before the code was given out but started after it ------------------------------
select pg_temp.act(6);
select pg_temp.draft('two');
select pg_temp.pledge('two', '{"amount_minor":"250"}');
select pg_temp.publish('two');
insert into t select 'later', public.create_partner_giveback_commitment('60784000-0000-4000-8000-000000000001',
  pg_temp.terms(jsonb_build_object('amount_minor', '900', 'offer_id', pg_temp.id('two'))));
select pg_temp.act(1);
select pg_temp.claim('b', 'two', 'plain');
select pg_temp.act(6);
select pg_temp.end_pledge(pg_temp.pledge_id('two', 250));
select public.set_partner_contribution_commitment_state(pg_temp.id('later'), 'active', 'QA');
select pg_temp.end_pledge(pg_temp.id('later'));
select pg_temp.use('b');
select is(pg_temp.pledged('b'), '250 R684 Fund guardian_choice', 'a pledge that started later is not the one the code was given out with');

-- While another pledge runs, that one applies ----------------------------------------------------
select pg_temp.act(6);
select pg_temp.draft('three');
select pg_temp.pledge('three', '{"amount_minor":"300"}');
select pg_temp.publish('three');
select pg_temp.act(1);
select pg_temp.claim('c', 'three', 'plain');
select pg_temp.act(6);
select pg_temp.pledge('three', '{"amount_minor":"400"}');
select pg_temp.use('c');
select is(pg_temp.pledged('c'), '400 R684 Fund guardian_choice', 'a replaced pledge gives way to the new one');

select throws_ok($$select * from private.offer_claim_pledges$$, '42501', null, 'no signed-in user reads the record directly');
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (false, 'pgTAP');
select is(private.giveback_commitment_at_claim(pg_temp.id('c')), null, 'switched off, no code owes a pledge');

select * from finish();
rollback;

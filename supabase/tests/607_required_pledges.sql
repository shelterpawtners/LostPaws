-- #607: every offer carries a shelter pledge. Synthetic data; all rolled back.
-- Personas (seed): Guardian 10..01, admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(50);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('60770000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R677 Shop', 'active', false),
  ('60770000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R677 Demo', 'active', true),
  ('60770000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', 'R677 Card Shelter', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status)
select ('60770000-0000-4000-8000-00000000000' || n)::uuid, '10000000-0000-0000-0000-000000000006', 'owner', 'active' from generate_series(1, 2) n;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select ('60770000-0000-4000-8000-00000000000' || n)::uuid, 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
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
    select offer_id, offer_version_id from public.create_structured_offer(('60770000-0000-4000-8000-00000000000' || p_org)::uuid, 'pets', jsonb_build_object(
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
  select exists(select 1 from public.public_structured_offers('60770000-0000-4000-8000-000000000001') where offer_id = pg_temp.id(p_k)) $$;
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
select pg_temp.pet('carded', 'R677 Card Shelter', '60770000-0000-4000-8000-000000000003');

-- Switched off: nothing changes ------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(6);
select pg_temp.draft('old');
select is(pg_temp.publish('old'), 'published', 'while pledges are off, an offer needs none');
select ok(pg_temp.listed('old'), 'and is listed');
select throws_ok($$select pg_temp.pledge('old')$$, '23514', 'Shelter pledges are not open yet', 'no pledge can be set yet');
select pg_temp.act(1);
select lives_ok($$select pg_temp.claim('early', 'old', 'plain')$$, 'and codes are given out');

-- Switched on ------------------------------------------------------------------------------------
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP');
set local role authenticated;
select pg_temp.act(5);
insert into t select 'fund', public.record_giveback_recipient(null, '{"public_name":"R677 Fund","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
insert into t select 'pending', public.record_giveback_recipient(null, '{"public_name":"R677 Pending"}');

-- An offer that was already live
select pg_temp.act(1);
select is(pg_temp.listed('old'), false, 'a live offer without a pledge is no longer listed');
select throws_ok($$select pg_temp.claim('x', 'old', 'plain')$$, '23514', 'Offer is not claimable', 'and gives out no new codes');
select lives_ok($$select pg_temp.use('early')$$, 'a code already given out still works');
select is(pg_temp.pledged('early'), null, 'and owes no pledge, because none was promised');
select pg_temp.act(6);
select is(pg_temp.pledge('old', jsonb_build_object('recipient_by_guardian', false, 'donation_recipient_id', pg_temp.id('fund'))), 'active', 'adding a pledge to a live offer starts it');
select ok(pg_temp.listed('old'), 'and the offer is back');

-- A new offer
select pg_temp.draft('new');
select throws_ok($$select pg_temp.publish('new')$$, '23514', 'Add a shelter pledge of at least $1 for each use before this offer goes live', 'a new offer cannot go live without a pledge');
select throws_ok($$select pg_temp.pledge('new', '{"amount_minor":"99"}')$$, '23514', 'The smallest pledge is $1 for each redeemed reward', 'less than $1 is refused');
select throws_ok($$select pg_temp.pledge('new', jsonb_build_object('donation_recipient_id', pg_temp.id('fund')))$$, '22023', 'Choose a shelter or let the Guardian pick, not both', 'the shelter is chosen by one of them');
select throws_ok($$select pg_temp.pledge('new', '{"recipient_by_guardian":false}')$$, '42501', 'Recipient has not authorized give-back gifts', 'and by somebody');
select is(pg_temp.pledge('new', jsonb_build_object('starts_on', pg_temp.today() + 5)), 'draft', 'a pledge waits with its draft offer');
select throws_ok($$select pg_temp.publish('new')$$, '23514', 'Add a shelter pledge of at least $1 for each use before this offer goes live', 'one that starts after the offer does not count');
select is(pg_temp.pledge('new'), 'draft', 'one that covers the first day');
select is(pg_temp.publish('new'), 'published', 'lets the offer go live');
select is(pg_temp.pledges('new'), 'active 100, draft 100', 'and starts with it');
select ok(pg_temp.listed('new'), 'so the offer is listed');

-- Replacing, ending and resuming
select is(pg_temp.pledge('new', '{"amount_minor":"200"}'), 'active', 'a new pledge replaces the running one');
select is(pg_temp.pledges('new'), 'draft 100, ended 100, active 200', 'which ends');
select public.set_partner_contribution_commitment_state((select commitment_id from public.partner_giveback_pledges('60770000-0000-4000-8000-000000000001')
  where offer_id = pg_temp.id('new')), 'ended', 'QA');
select is(pg_temp.listed('new'), false, 'an offer whose pledge ended is not listed');
select public.set_structured_offer_status(pg_temp.id('new'), 'pause');
select throws_ok($$select public.set_structured_offer_status(pg_temp.id('new'), 'resume')$$, '23514', 'Add a shelter pledge of at least $1 for each use before this offer goes live', 'nor can it be resumed: an old draft does not come back');
select is(pg_temp.pledge('new'), 'active', 'a paused offer can get a new pledge');
select lives_ok($$select public.set_structured_offer_status(pg_temp.id('new'), 'resume')$$, 'and is then resumed');

-- An offer held for review
select pg_temp.draft('held', 1, 9000);
select throws_ok($$select pg_temp.publish('held')$$, '23514', 'Add a shelter pledge of at least $1 for each use before this offer goes live', 'an offer that will be held needs its pledge first');
select pg_temp.pledge('held');
select is(pg_temp.publish('held'), 'held', 'then it is held');
select is(pg_temp.pledges('held'), 'draft 100', 'and its pledge waits');
set local role postgres;
insert into t select 'hold', id from private.offer_screening_holds where offer_version_id = pg_temp.id('held_v');
set local role authenticated;
select pg_temp.act(5);
select is((select version_status from public.platform_review_held_offer(pg_temp.id('hold'), 'approve', 'QA approved')), 'published', 'an approved offer goes live');
select is(pg_temp.pledges('held'), 'active 100', 'with its pledge');

-- Demo offers
select pg_temp.act(6);
select pg_temp.draft('demo', 2);
select is(pg_temp.publish('demo'), 'published', 'a demo offer needs no pledge');

-- Who sets it
select pg_temp.act(1);
select throws_ok($$select pg_temp.pledge('new')$$, '42501', 'Only an owner or administrator of the business can set a pledge', 'a Guardian cannot set a pledge');

-- Hero and the floor -----------------------------------------------------------------------------
select pg_temp.act(6);
select is(pg_temp.pledge('held', '{"typical_sale_minor":"1500","pledge_percent_bps":"500"}'), 'active', '5 percent of $15 is saved as the $1 minimum');
select throws_ok($$select pg_temp.pledge('held', '{"pledge_level":"hero","typical_sale_minor":"1500","pledge_percent_bps":"500"}')$$, '23514', 'A Hero pledge is at least $5 for each redeemed reward', 'a Hero pledges $5 or more');
select is(pg_temp.pledge('held', '{"pledge_level":"hero","amount_minor":"500","typical_sale_minor":"1500","pledge_percent_bps":"500"}'), 'active', '$5 on a $15 sale');
select throws_ok($$select pg_temp.pledge('held', '{"pledge_level":"hero","amount_minor":"500","typical_sale_minor":"15000","pledge_percent_bps":"500"}')$$, 'P0001', null, 'but not on a $150 sale');
select is(pg_temp.pledge('held', '{"pledge_level":"hero","amount_minor":"750","typical_sale_minor":"15000","pledge_percent_bps":"500"}'), 'active', 'where 5 percent is $7.50');
select throws_ok($$select pg_temp.pledge('held', '{"pledge_level":"hero","amount_minor":"600"}')$$, '23514', 'A Hero pledge is $5 or 5 percent of the sale, whichever is more', 'a Hero pledge states its sale');
select is((select pledge_level from public.partner_giveback_pledges('60770000-0000-4000-8000-000000000001') where offer_id = pg_temp.id('held')), 'hero', 'the business sees its level');

-- Who receives -----------------------------------------------------------------------------------
select pg_temp.act(1);
select throws_ok($$select pg_temp.claim('x', 'new', 'plain')$$, '23514', 'Pick the shelter that receives this offer''s pledge', 'with no card and no business choice, the Guardian picks first');
select throws_ok($$select public.choose_pledge_shelter(pg_temp.id('pending'))$$, '23514', 'Choose a shelter from the list', 'only a shelter that agreed can be picked');
select lives_ok($$select pg_temp.claim('card', 'new', 'carded')$$, 'a pet with a ShelterCARD needs no pick');
select public.choose_pledge_shelter(pg_temp.id('fund'));
select pg_temp.claim('picked', 'new', 'plain');
select pg_temp.claim('chosen', 'old', 'plain');
select pg_temp.use(k) from unnest(array['card', 'picked', 'chosen']) k;
select is(pg_temp.pledged('card'), '100 R677 Card Shelter sheltercard', 'the card''s shelter comes first');
select is(pg_temp.pledged('chosen'), '100 R677 Fund business_choice', 'then the business''s choice');
select is(pg_temp.pledged('picked'), '100 R677 Fund guardian_choice', 'then the Guardian''s pick');
set local role anon;
select results_eq($$select amount_minor, recipient_name, giving_partner_name from public.public_offer_giveback(pg_temp.id('new'))$$,
  $$values (100::bigint, null::text, 'Every.org'::text)$$, 'the public page names no shelter when the Guardian picks');

-- Ending a pledge never frees a code from it.
set local role postgres;
-- One transaction has one clock: the pledge ended earlier has to be the older one.
update public.partner_contribution_commitments set created_at = created_at - interval '1 hour' where offer_id = pg_temp.id('new') and status = 'ended';
set local role authenticated;
select pg_temp.act(1);
select pg_temp.claim('late', 'new', 'plain');
select pg_temp.act(6);
select public.set_partner_contribution_commitment_state((select commitment_id from public.partner_giveback_pledges('60770000-0000-4000-8000-000000000001')
  where offer_id = pg_temp.id('new')), 'ended', 'QA');
select pg_temp.use('late');
select is(pg_temp.pledged('late'), '100 R677 Fund guardian_choice', 'a code keeps the pledge it was given out with');
select throws_ok($$select private.start_offer_pledge(null)$$, '42501', null, 'no API role can start a pledge directly');

select lives_ok($$set constraints all immediate$$, 'every deferred check passes');
select * from finish();
rollback;

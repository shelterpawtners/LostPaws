-- Issue 582: certified-only percentage and amount discounts.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): A 10..01, business owner 10..06.
-- Pets of A: Ash (verified adoption), Birch (no record).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d0a0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'UA Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d0a0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d0a0000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where status = 'active' and guardian_id = '10000000-0000-0000-0000-000000000001';
insert into public.pets(id, created_by, name, species) values
  ('6f0a0000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Ash', 'dog'),
  ('6f0a0000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001', 'Birch', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
select p.id, p.created_by, 'primary', 'active', now() - interval '2 years', 'onboarding'
from public.pets p where p.id::text like '6f0a0000-%';
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at) values
  ('6f0a0000-0000-4000-8000-000000000001', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;
create function pg_temp.o(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
create function pg_temp.pet(n integer) returns uuid language sql as $$ select ('6f0a0000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.draft(p_k text, p_benefits jsonb) returns uuid language plpgsql as $$
declare v uuid;
begin
  select offer_version_id into v from public.create_structured_offer('2d0a0000-0000-4000-8000-000000000001', 'pets',
    jsonb_build_object('title', 'UA ' || p_k, 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'Ask',
      'open_ended', true, 'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'certified_only', 'benefits', p_benefits));
  -- The tier check is deferred to commit; a rolled-back test forces it.
  set constraints all immediate;
  set constraints all deferred;
  insert into t_ids values (p_k, (select offer_id from public.offer_versions where id = v));
  return v;
end $$;
create function pg_temp.publish(p_k text, p_benefits jsonb) returns void language plpgsql as $$
declare v uuid;
begin
  v := pg_temp.draft(p_k, p_benefits);
  perform public.acknowledge_structured_offer_terms(v, (select draft_revision from public.offer_versions where id = v));
  perform public.publish_structured_offer(v, (select draft_revision from public.offer_versions where id = v));
  set constraints all immediate;
  set constraints all deferred;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);

select lives_ok($$select pg_temp.publish('percent', '{"certified":{"kind":"percent_off","percent_bps":1500}}')$$,
  'a certified-only percentage publishes');
select lives_ok($$select pg_temp.publish('amount', '{"standard":null,"certified":{"kind":"amount_off","amount_minor":500,"currency_code":"USD"}}')$$,
  'a certified-only amount publishes');

-- Server-side refusals ------------------------------------------------------------------------------
select throws_ok($$select pg_temp.draft('both', '{"standard":{"kind":"percent_off","percent_bps":500},"certified":{"kind":"percent_off","percent_bps":1500}}')$$,
  '23514', 'A certified-only benefit has no standard tier', 'a standard percentage on certified-only is refused');
select throws_ok($$select pg_temp.draft('bothamount', '{"standard":{"kind":"amount_off","amount_minor":100,"currency_code":"USD"},"certified":{"kind":"amount_off","amount_minor":500,"currency_code":"USD"}}')$$,
  '23514', 'A certified-only benefit has no standard tier', 'a standard amount on certified-only is refused');
select throws_ok($$select pg_temp.draft('zero', '{"certified":{"kind":"percent_off","percent_bps":0}}')$$,
  null, null, 'a zero percentage is refused');
select throws_ok($$select pg_temp.draft('over', '{"certified":{"kind":"percent_off","percent_bps":10001}}')$$,
  null, null, 'more than 100 percent is refused');
select throws_ok($$select pg_temp.draft('free', '{"certified":{"kind":"amount_off","amount_minor":0,"currency_code":"USD"}}')$$,
  null, null, 'a zero amount is refused');
select throws_ok($$select pg_temp.draft('nocurrency', '{"certified":{"kind":"amount_off","amount_minor":500}}')$$,
  null, null, 'an amount without a currency is refused');

-- Public read ---------------------------------------------------------------------------------------
set local role anon;
select results_eq($$select reward_form, standard_benefit, certified_benefit->>'percent_bps'
    from public.public_structured_offers() where offer_id = pg_temp.o('percent')$$,
  $$values ('certified_only'::text, null::jsonb, '1500'::text)$$, 'the public percentage offer has no standard benefit');
select results_eq($$select reward_form, standard_benefit, certified_benefit->>'amount_minor'
    from public.public_structured_offers() where offer_id = pg_temp.o('amount')$$,
  $$values ('certified_only'::text, null::jsonb, '500'::text)$$, 'the public amount offer has no standard benefit');

-- Claims --------------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('percent'), pg_temp.pet(1))$$,
  $$values ('certified'::text, pg_temp.pet(1))$$, 'a verified shelter pet claims the percentage');
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('amount'), pg_temp.pet(1))$$,
  $$values ('certified'::text, pg_temp.pet(1))$$, 'a verified shelter pet claims the amount');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('percent'), pg_temp.pet(2))$$,
  '23514', 'This offer is for adopted shelter pets', 'an unverified pet is refused the percentage');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('amount'), pg_temp.pet(2))$$,
  '23514', 'This offer is for adopted shelter pets', 'an unverified pet is refused the amount');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('percent'), null)$$,
  '23514', 'Choose a pet to claim this offer', 'no pet is refused the percentage');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('amount'), null)$$,
  '23514', 'Choose a pet to claim this offer', 'no pet is refused the amount');
select is((select count(*)::integer from public.offer_claims where offer_id in (pg_temp.o('percent'), pg_temp.o('amount'))),
  2, 'refused claims leave nothing behind');

select * from finish();
rollback;

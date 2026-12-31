-- #607 packet S5: shelter staff use the ShelterCARD of a pet in their care.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): Guardian A 10..01, B 10..02, other shelter 10..03, shelter
-- owner 10..04, platform admin 10..05, business owner 10..06, shelter staff 10..07.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;

-- These adoptions have their paperwork; 607_adoption_paperwork_and_confirmation.sql tests that rule.
create function pg_temp.with_paperwork() returns trigger language plpgsql security definer as $$
begin
  new.paperwork_path := 'shelter/' || new.shelter_organization_id || '/' || new.id || '/' || gen_random_uuid() || '.pdf';
  new.paperwork_uploaded_at := clock_timestamp();
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', new.paperwork_path);
  return new;
end $$;
create trigger t_with_paperwork before insert on private.adoption_activations
  for each row execute function pg_temp.with_paperwork();
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5e500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S5 Humane Society', 'active', now(), false),
  ('5e500000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'S5 Other Rescue', 'active', now(), false),
  ('5e500000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'S5 Pet Shop', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5e500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5e500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5e500000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('5e500000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select '5e500000-0000-4000-8000-000000000003', s, 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from unnest(array['pets', 'people']) s;

create temp table t(k text primary key, id uuid, pet_id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.pet(p_k text) returns uuid language sql as $$ select pet_id from t where k = p_k $$;
create function pg_temp.code(p_k text) returns text language sql as $$ select code from t where k = p_k $$;
create function pg_temp.add(p_k text) returns boolean language plpgsql as $$
begin
  insert into t select p_k, r.shelter_pet_id, r.pet_id from public.add_shelter_pet('5e500000-0000-4000-8000-000000000001',
    jsonb_build_object('pet_name', p_k, 'species', 'dog')) r;
  return true;
end $$;
create function pg_temp.publish(p_k text, p_side text, p_limits jsonb default '{}') returns boolean language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('5e500000-0000-4000-8000-000000000003', p_side,
    jsonb_build_object('title', p_k, 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'R', 'open_ended', true,
      'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'greater_value',
      'benefits', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}'::jsonb) || p_limits);
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t(k, id) select p_k, offer_id from public.offer_versions where id = v;
  return true;
end $$;
-- The current caller claims for a shelter pet. Returns the benefit tier.
create function pg_temp.claim(p_k text, p_pet text, p_offer text) returns text language plpgsql as $$
declare r record;
begin
  select * into r from public.claim_shelter_pet_offer(pg_temp.id(p_pet), pg_temp.id(p_offer));
  insert into t(k, id, code) values (p_k, r.claim_id, r.redeem_code);
  return r.tier_applied;
end $$;
-- The shop uses a code.
create function pg_temp.use(p_k text) returns uuid language plpgsql as $$
begin
  perform pg_temp.act(6);
  perform * from public.validate_redemption_code(pg_temp.code(p_k));
  return public.confirm_redemption(pg_temp.code(p_k));
end $$;
create function pg_temp.offer(p_pet text, p_offer text) returns jsonb language sql as $$
  select to_jsonb(l) from public.list_shelter_pet_offers(pg_temp.id(p_pet)) l where l.offer_id = pg_temp.id(p_offer) $$;
create function pg_temp.state(p_k text) returns text language sql as $$
  select l.display_state from public.list_shelter_offer_claims('5e500000-0000-4000-8000-000000000001') l where l.claim_id = pg_temp.id(p_k) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1. Boundary --------------------------------------------------------------------------
select is((select count(*)::integer from unnest(array['list_shelter_pet_offers(uuid)', 'claim_shelter_pet_offer(uuid,uuid,uuid,uuid,text)',
    'shelter_claim_code(uuid)', 'list_shelter_offer_claims(uuid,uuid,integer,timestamptz,uuid)']) f
  where has_function_privilege('anon', 'public.' || f, 'EXECUTE') or not has_function_privilege('authenticated', 'public.' || f, 'EXECUTE')),
  0, 'only signed-in callers reach the shelter offer commands');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and (p.proname like 's5\_%' or p.proname in ('record_redemption', 'd5_find_redeemable_token', 'sheltercard_recipient'))
    and (has_function_privilege('authenticated', p.oid, 'EXECUTE') or has_function_privilege('anon', p.oid, 'EXECUTE'))),
  0, 'no client calls the private helpers');
select ok(not has_table_privilege('authenticated', 'private.shelter_offer_claims', 'SELECT')
  and not has_table_privilege('anon', 'private.shelter_offer_claims', 'SELECT'), 'no client reads who claimed');

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('One each', 'pets', '{"per_pet_limit":1}');
select pg_temp.publish('Per guardian', 'pets', '{"per_guardian_limit":1}');
select pg_temp.publish('Open', 'pets');
select pg_temp.publish('Last one', 'pets', '{"availability_limit":1}');
select pg_temp.publish('For people', 'people');
select pg_temp.act(4);
select pg_temp.add('Rex'), pg_temp.add('Bella'), pg_temp.add('Milo'), pg_temp.add('Luna');

-- 2. Who may use the card ----------------------------------------------------------------
select pg_temp.act(3);
select throws_ok($$select pg_temp.claim('x', 'Rex', 'Open')$$, '42501', null, 'another shelter cannot claim for the pet');
select throws_ok($$select * from public.list_shelter_pet_offers(pg_temp.id('Rex'))$$, '42501', null, 'nor see its offers');
select throws_ok($$select * from public.list_shelter_offer_claims('5e500000-0000-4000-8000-000000000001')$$, '42501', null, 'nor its claims');
select pg_temp.act(1);
select throws_ok($$select pg_temp.claim('x', 'Rex', 'Open')$$, '42501', null, 'a person who is not staff cannot claim');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.id('Open'), pg_temp.pet('Rex'))$$, '42501', null,
  'nor claim the shelter''s pet as a Guardian');
select throws_ok($$select * from public.claim_shelter_pet_offer(gen_random_uuid(), pg_temp.id('Open'))$$, '42501', null,
  'an unknown pet gives the same answer');

-- 3. Staff see offers and claim ------------------------------------------------------------
select pg_temp.act(7);
select is((pg_temp.offer('Rex', 'Open') - array['offer_id', 'offer_version_id']) @> '{"tier":"certified","claimable":true,"open_claim_id":null,"business_name":"S5 Pet Shop"}',
  true, 'staff see the shelter pet benefit');
select is(pg_temp.offer('Rex', 'For people'), null, 'an offer for people is not listed for a pet');
select is(pg_temp.claim('rex1', 'Rex', 'One each'), 'certified', 'a plain staff member claims the shelter pet benefit');
select throws_ok($$select pg_temp.claim('x', 'Rex', 'For people')$$, '23514', 'This offer is for people, so it cannot be used on a pet''s ShelterCARD',
  'an offer for people is refused');
select is((pg_temp.offer('Rex', 'One each') ->> 'open_claim_id')::uuid, pg_temp.id('rex1'), 'the open code is offered again');
select is(pg_temp.offer('Rex', 'One each') ->> 'limit_reached', 'per_pet', 'the per-pet limit applies');
select throws_ok($$select pg_temp.claim('x', 'Rex', 'One each')$$, '23514', null, 'a second claim for the same pet is refused');
select is(pg_temp.claim('bella1', 'Bella', 'One each'), 'certified', 'another pet has its own allowance');
select is(pg_temp.claim('rexg', 'Rex', 'Per guardian'), 'certified', 'a limit per Guardian allows one');
select throws_ok($$select pg_temp.claim('x', 'Rex', 'Per guardian')$$, '23514', null, 'and counts for each pet');
select throws_ok($$select * from public.claim_shelter_pet_offer(pg_temp.id('Rex'), pg_temp.id('Open'), p_expected_tier => 'standard')$$,
  '23514', null, 'a changed benefit is reviewed first');

-- 4. The code, for the shelter's team only -----------------------------------------------------
select pg_temp.act(4);
select is((select redeem_code from public.shelter_claim_code(pg_temp.id('rex1'))), pg_temp.code('rex1'), 'a colleague opens the same code');
select pg_temp.act(3);
select throws_ok($$select * from public.shelter_claim_code(pg_temp.id('rex1'))$$, '42501', null, 'another shelter cannot');
select pg_temp.act(6);
select throws_ok($$select * from public.shelter_claim_code(pg_temp.id('rex1'))$$, '42501', null, 'the business cannot');
select pg_temp.act(7);
select throws_ok($$select * from public.guardian_claim_code(pg_temp.id('rex1'))$$, '42501', null, 'it is not the staff member''s own offer');
select is((select count(*)::integer from public.offer_claim_details()), 0, 'nor in their own offer history');
select is((select count(*)::integer from public.offer_claims), 0, 'staff do not read claim rows directly');

-- 5. The counter ----------------------------------------------------------------------------
select pg_temp.act(6);
select is((select to_jsonb(b) - array['claim_id', 'claimed_at', 'expires_at', 'offer_id']
    from public.business_offer_claims('5e500000-0000-4000-8000-000000000003') b where b.claim_id = pg_temp.id('rex1')),
  '{"offer_title":"One each","guardian_name":"S5 Humane Society","pet_name":"Rex","display_state":"claimed","redeemed_at":null,"redeem_code":null}'::jsonb,
  'the business sees the shelter and the pet, not the staff member or the code');
select is((select certified_shelter_pet from public.validate_redemption_code(pg_temp.code('rex1'))), true, 'the counter sees a certified shelter pet');
select isnt(public.confirm_redemption(pg_temp.code('rex1')), null, 'and uses the code');
select isnt(public.mark_claim_redeemed(pg_temp.id('bella1')), null, 'the claimed list works too');
reset role;
select is((select row(r.guardian_id, r.shelter_organization_id, r.pet_id, r.shelterpawtners_relationship)::text from public.redemptions r where r.claim_id = pg_temp.id('rex1')),
  row(null::uuid, '5e500000-0000-4000-8000-000000000001'::uuid, pg_temp.pet('Rex'), 'first_known')::text, 'the redemption belongs to the shelter');
select is((select r.shelterpawtners_relationship from public.redemptions r where r.claim_id = pg_temp.id('bella1')), 'returning',
  'the shelter''s next visit is a returning one');
select is((select claimed_by from private.shelter_offer_claims where claim_id = pg_temp.id('rex1')), '10000000-0000-0000-0000-000000000007'::uuid,
  'the staff member is recorded');
select throws_ok($$update public.offer_claims set guardian_id = '10000000-0000-0000-0000-000000000001' where id = pg_temp.id('rex1')$$, '23514', null,
  'a claim never has two holders');
set local role authenticated;
select pg_temp.act(4);
select is((select row(l.display_state, l.pet_name, l.tier_applied, l.claimed_by_name is not null)::text
    from public.list_shelter_offer_claims('5e500000-0000-4000-8000-000000000001', pg_temp.id('Rex')) l where l.claim_id = pg_temp.id('rex1')),
  '(redeemed,Rex,certified,t)', 'the shelter sees what was used and by whom');
select throws_ok($$select * from public.shelter_claim_code(pg_temp.id('rex1'))$$, '23514', null, 'a used code is not opened again');

-- First come, first served across holders: two pets, one use.
select pg_temp.claim('last1', 'Rex', 'Last one'), pg_temp.claim('last2', 'Bella', 'Last one');
select isnt(pg_temp.use('last1'), null, 'the first code takes the last use');
select throws_ok($$select pg_temp.use('last2')$$, '23514', null, 'the second is refused at the counter');

-- The administrator sees the shelter as the holder.
select pg_temp.act(5);
select is((select row(x.member_id, x.member_name, x.shelter_name, x.state)::text from public.platform_transactions('5e500000-0000-4000-8000-000000000003') x
    where x.claim_id = pg_temp.id('rex1')), '(,,"S5 Humane Society",redeemed)', 'the administrator sees which shelter used it');
select pg_temp.act(6);

-- 6. A reversal gives the allowance back --------------------------------------------------------
select lives_ok($$select public.reverse_redemption((select id from public.redemptions where claim_id = pg_temp.id('bella1')), 'Wrong pet')$$, 'the business reverses');
select pg_temp.act(4);
select is(pg_temp.state('bella1'), 'reversed', 'the shelter sees the reversal');
select is(pg_temp.claim('bella2', 'Bella', 'One each'), 'certified', 'and may claim again');

-- 7. A paused shelter, a card taken back ------------------------------------------------------------
select pg_temp.claim('milo1', 'Milo', 'Open');
reset role;
update public.organizations set status = 'suspended' where id = '5e500000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act(6);
select throws_ok($$select * from public.validate_redemption_code(pg_temp.code('milo1'))$$, '23514', null, 'a paused shelter''s code is refused before anything is given');
select throws_ok($$select public.mark_claim_redeemed(pg_temp.id('milo1'))$$, '23514', null, 'on the claimed list too');
select pg_temp.act(4);
select throws_ok($$select pg_temp.claim('x', 'Milo', 'Open')$$, '42501', null, 'and it cannot claim');
reset role;
update public.organizations set status = 'active' where id = '5e500000-0000-4000-8000-000000000001';
update public.pawsport_certificates set status = 'revoked', revoked_at = now(), revoke_reason = 'QA' where pet_id = pg_temp.pet('Luna');
update public.organization_memberships set status = 'revoked' where user_id = '10000000-0000-0000-0000-000000000007'
  and organization_id = '5e500000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act(4);
select is(pg_temp.offer('Luna', 'Open') ->> 'reason', 'card_not_active', 'without a standing card there is no benefit');
select throws_ok($$select pg_temp.claim('x', 'Luna', 'Open')$$, '23514', 'This pet''s ShelterCARD is not active', 'and no claim');
select pg_temp.act(7);
select throws_ok($$select * from public.shelter_claim_code(pg_temp.id('milo1'))$$, '42501', null, 'staff who left cannot open codes');

-- 8. The pet leaves the shelter ----------------------------------------------------------------------
select pg_temp.act(4);
select lives_ok($$select * from public.withdraw_shelter_pet(pg_temp.id('Milo'), 'Moved to a partner')$$, 'the shelter withdraws a pet');
select is(pg_temp.state('milo1'), 'cancelled', 'its open code is closed');
select throws_ok($$select pg_temp.claim('x', 'Milo', 'Open')$$, '23514', null, 'and it claims nothing more');
select pg_temp.act(6);
select is((select count(*)::integer from public.validate_redemption_code(pg_temp.code('milo1'))), 0, 'the counter does not accept the code');

-- Rex is adopted by Guardian A, by signup code.
select pg_temp.act(4);
select pg_temp.claim('rexopen', 'Rex', 'Open');
create temp table t_act on commit drop as select * from public.name_shelter_pet_guardian(pg_temp.id('Rex'),
  jsonb_build_object('adopter_name', 'Pat Adopter', 'adopter_email', 'adopter-s5@example.invalid',
    'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
create temp table t_code on commit drop as select * from public.issue_adoption_signup_code((select activation_id from t_act));
select pg_temp.act(1);
select is((select result || '/' || (pet_id = pg_temp.pet('Rex')) from public.accept_adoption_signup_code((select signup_code from t_code))),
  'accepted/true', 'the Guardian accepts the same pet');
select is((select count(*)::integer from public.offer_claim_details()  d where d.claim_id in (select id from t where k like 'rex%')), 0,
  'the Guardian does not see the shelter''s claims');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.id('One each'), pg_temp.pet('Rex'))$$, '23514', null,
  'the use the shelter made still counts for the pet');
select lives_ok($$insert into t(k, id, code) select 'guardian', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('Open'), pg_temp.pet('Rex'))$$,
  'the Guardian now claims with the same card');
select pg_temp.act(4);
select is(pg_temp.state('rexopen') || '/' || pg_temp.state('rex1'), 'cancelled/redeemed', 'the shelter keeps its own history and its open code is closed');
select is(pg_temp.state('guardian'), null, 'the shelter does not see the Guardian''s claim');
select throws_ok($$select pg_temp.claim('x', 'Rex', 'Open')$$, '23514', null, 'the shelter can no longer use the card');
select throws_ok($$select * from public.shelter_claim_code(pg_temp.id('guardian'))$$, '42501', null, 'or open the Guardian''s code');
select isnt(pg_temp.use('guardian'), null, 'the Guardian''s code works at the counter');

-- 9. The pledge goes to the shelter that holds the pet ----------------------------------------------
reset role;
select is(private.sheltercard_recipient(null, pg_temp.pet('Luna')), null, 'a card taken back names no shelter');
select is(private.sheltercard_recipient(null, pg_temp.pet('Milo')), null, 'nor does a withdrawn pet');
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP');
set local role authenticated;
select pg_temp.act(5);
insert into t(k, id) select 'choice', public.record_giveback_recipient(null, '{"public_name":"S5 Business Choice","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
select pg_temp.act(6);
insert into t(k, id) select 'pledge', public.create_partner_giveback_commitment('5e500000-0000-4000-8000-000000000003', jsonb_build_object(
  'donation_recipient_id', pg_temp.id('choice'), 'amount_minor', '500', 'monthly_cap_minor', '500',
  'starts_on', (now() at time zone 'America/Detroit')::date, 'ends_on', (now() at time zone 'America/Detroit')::date + 90));
select public.set_partner_contribution_commitment_state(pg_temp.id('pledge'), 'active', 'QA');
select pg_temp.act(4);
select pg_temp.claim('pledged1', 'Bella', 'Open'), pg_temp.claim('pledged2', 'Bella', 'Open');
insert into t(k, id) select 'redeemed', pg_temp.use('pledged1');
select throws_ok($$select pg_temp.use('pledged2')$$, '23514', null, 'the monthly pledge budget stops a shelter''s code too');
reset role;
select is((select row(d.organization_id, di.amount_minor)::text from public.donation_intents di join public.donation_recipients d on d.id = di.recipient_id
    where di.redemption_id = pg_temp.id('redeemed')),
  '(5e500000-0000-4000-8000-000000000001,500)', 'the pledge goes to the shelter that holds the pet, not the business''s choice');

select * from finish();
rollback;

-- #607: the administrator's page of all pets. Synthetic data; rolled back.
-- Personas (seed): Guardian 10..01, Guardian 10..02, shelter owner 10..04, platform admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.draft(p_k text, p_title text, p_extra jsonb default '{}') returns void language plpgsql as $$
declare v_offer uuid; v_version uuid; r integer;
begin
  select offer_id, offer_version_id, draft_revision into v_offer, v_version, r from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', p_title, 'summary', 'S', 'terms', 'The terms', 'redemption_instructions', 'R', 'open_ended', true,
      'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'greater_value',
      'benefits', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}'::jsonb) || p_extra);
  insert into t(k, v) values (p_k, v_offer), (p_k || '-v', v_version);
end $$;
create function pg_temp.publish(p_version uuid) returns text language plpgsql as $$
declare s text;
begin
  perform public.acknowledge_structured_offer_terms(p_version, (select draft_revision from public.offer_versions where id = p_version));
  select version_status into s from public.publish_structured_offer(p_version, (select draft_revision from public.offer_versions where id = p_version));
  return s;
end $$;
create function pg_temp.claim(p_k text, p_offer text) returns void language sql as $$
  insert into t select p_k, c.claim_id, c.redeem_code from public.claim_structured_offer(pg_temp.id(p_offer), pg_temp.id('pet')) c $$;
create function pg_temp.redeem(p_claim text) returns uuid language plpgsql as $$
begin
  perform * from public.validate_redemption_code((select code from t where k = p_claim));
  return public.confirm_redemption((select code from t where k = p_claim));
end $$;
create function pg_temp.rec(p text) returns jsonb language sql as $$ select public.platform_pet_record(pg_temp.id('pet')) -> p $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into t(k, v) values ('shop', gen_random_uuid()), ('demo', gen_random_uuid()), ('pet', gen_random_uuid());
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'AP Shop', 'active', false),
  (pg_temp.id('demo'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'AP Demo', 'active', true);
insert into public.organization_memberships(organization_id, user_id, role, status)
values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values (pg_temp.id('shop'), 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.pets(id, created_by, name, species) values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'AP Pet', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 year', 'onboarding');
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at)
values (pg_temp.id('pet'), 'AP Rescue', 'administrator_evidence_review', now() - interval '1 day');

-- A second pet with no home, and a chip and a past Guardian on the first.
insert into t(k, v) values ('stray', gen_random_uuid());
insert into public.pets(id, created_by, name, species) values (pg_temp.id('stray'), '10000000-0000-0000-0000-000000000002', 'AP Stray', 'cat');
insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, provenance_code, created_by)
select pg_temp.id('pet'), 'microchip', '985000000000607', code, '10000000-0000-0000-0000-000000000001' from public.provenance_types order by code limit 1;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, ended_at, start_reason, end_reason)
values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000002', 'primary', 'ended', now() - interval '3 years', now() - interval '2 years', 'onboarding', 'transferred');

set local role authenticated;
select pg_temp.be('06');
select pg_temp.draft('bath', 'Bath');
select pg_temp.publish(pg_temp.id('bath-v'));
select pg_temp.draft('trim', 'Trim');
select pg_temp.publish(pg_temp.id('trim-v'));
select pg_temp.be('01');
select pg_temp.claim('c1', 'bath');
select pg_temp.claim('c2', 'trim');
select pg_temp.be('06');
insert into t(k, v) select 'r1', pg_temp.redeem('c1');

-- Cases: one about the pet, one about a claim, one of its Guardian's, one unrelated.
-- Staff link the records, so the linked cases are written as the owner.
reset role;
insert into public.support_tickets(reporter_id, category, subject, description, related_pet_id)
values ('10000000-0000-0000-0000-000000000001', 'adoption_verification', 'AP about the pet', 'Details', pg_temp.id('pet'));
insert into public.support_tickets(reporter_id, category, subject, description, related_claim_id)
values ('10000000-0000-0000-0000-000000000001', 'marketplace_offer', 'AP about the claim', 'Details', pg_temp.id('c2'));
set local role authenticated;
select pg_temp.be('01');
insert into public.support_tickets(reporter_id, category, subject, description)
values ('10000000-0000-0000-0000-000000000001', 'bug', 'AP about the site', 'Details');
select pg_temp.be('02');
insert into public.support_tickets(reporter_id, category, subject, description)
values ('10000000-0000-0000-0000-000000000002', 'bug', 'AP someone else', 'Details');

-- Access ---------------------------------------------------------------------------------------
reset role;
create temp table calls(name text, q text);
grant select on calls to authenticated, anon;
insert into calls values
  ('list', 'select * from public.platform_pets()'),
  ('one pet', format('select * from public.platform_pets(p_pet_id => %L)', pg_temp.id('pet'))),
  ('record', format('select public.platform_pet_record(%L)', pg_temp.id('pet'))),
  ('unknown record', format('select public.platform_pet_record(%L)', gen_random_uuid())),
  ('transactions', format('select * from public.platform_transactions(p_pet_id => %L)', pg_temp.id('pet')));
set local role anon;
select throws_ok(q, '42501', null, 'anon is refused: ' || name) from calls;
set local role authenticated;
select pg_temp.be('01');
select throws_ok(q, '42501', null, 'the pet''s own Guardian is refused: ' || name) from calls;
select pg_temp.be('04');
select throws_ok(q, '42501', null, 'shelter staff are refused: ' || name) from calls;
select pg_temp.be('06');
select throws_ok(q, '42501', null, 'a business owner is refused: ' || name) from calls;
select throws_ok(format('select private.ap_open_dispute(%L)', pg_temp.id('r1')), '42501', null, 'the dispute helper is not callable');
select throws_ok(format('select * from private.ap_pet_cases(%L)', pg_temp.id('pet')), '42501', null, 'nor the case helper');
reset role;
update public.user_roles set revoked_at = now() where user_id = '10000000-0000-0000-0000-000000000005' and role_code = 'platform_admin';
set local role authenticated;
select pg_temp.be('05');
select throws_ok(q, '42501', null, 'a former administrator is refused: ' || name) from calls;
reset role;
update public.user_roles set revoked_at = null where user_id = '10000000-0000-0000-0000-000000000005' and role_code = 'platform_admin';
set local role authenticated;

-- List --------------------------------------------------------------------------------------------
select results_eq(format('select pet_name, home, guardian_name, guardian_count, shelter_name, card_state, certificate_code is not null, adoption_state from public.platform_pets(p_pet_id => %L)', pg_temp.id('pet')),
  $$values ('AP Pet'::text, 'guardian'::text, 'Guardian A'::text, 1, 'AP Rescue'::text, 'active'::text, true, 'verified'::text)$$, 'a certified pet with its Guardian');
select results_eq(format('select claimed_count, redeemed_count, reversed_count, open_case_count, case_count, look_reasons, total_count from public.platform_pets(p_pet_id => %L)', pg_temp.id('pet')),
  $$values (2, 1, 0, 2, 2, array['support_open'], 1::bigint)$$, 'its card use and its own cases are counted');
select results_eq(format('select home, guardian_id, card_state, adoption_state, look_reasons from public.platform_pets(p_pet_id => %L)', pg_temp.id('stray')),
  $$values ('none'::text, null::uuid, 'none'::text, 'none'::text, array['no_home'])$$, 'a pet nobody looks after is flagged');
select is((select count(*)::int from public.platform_pets(p_query => 'ap P')), 1, 'search finds a name in any case');
select is((select count(*)::int from public.platform_pets(p_query => 'GUARDIAN-A@')), 1, 'or a Guardian''s email');
select is((select count(*)::int from public.platform_pets(p_query => (select certificate_code from public.platform_pets(p_pet_id => pg_temp.id('pet'))))), 1, 'or a card code');
select is((select count(*)::int from public.platform_pets() where pet_name like 'Demo%'), 0, 'demo pets are left out');
select ok((select count(*) = 1 and min(total_count) >= 2 from public.platform_pets(p_limit => 1)), 'paged with a total');
select is((select count(*)::int from public.platform_pets() x where strpos(x::text, '985000000000607') > 0), 0, 'the list holds no microchip number');

-- Record -----------------------------------------------------------------------------------------
select throws_ok(format('select public.platform_pet_record(%L)', gen_random_uuid()), 'P0002', null, 'an unknown pet is refused');
select throws_ok($$select public.platform_pet_record('30000000-0000-0000-0000-000000000001')$$, 'P0002', null, 'and a demo pet');
select is(pg_temp.rec('microchips') -> 0 ->> 'number', '985000000000607', 'the record has the microchip');
select is((select string_agg(g ->> 'name' || ':' || (g ->> 'status'), ',') from jsonb_array_elements(pg_temp.rec('guardians')) g),
  'Guardian A:active,Guardian B:ended', 'and every Guardian, the current one first');
select is((select string_agg(c ->> 'subject' || ':' || (c ->> 'about'), ',' order by c ->> 'subject') from jsonb_array_elements(pg_temp.rec('cases')) c),
  'AP about the claim:card,AP about the pet:pet,AP about the site:guardian', 'cases say what they are about, and nobody else''s are here');
select is(jsonb_array_length(pg_temp.rec('cards')), 1, 'its card');
select is(pg_temp.rec('adoptions') -> 0 ->> 'status', 'verified', 'its adoption');
select is(pg_temp.rec('pledges'), '[]'::jsonb, 'no pledge is recorded while pledges are off');

-- Card use ------------------------------------------------------------------------------------------
select is((select string_agg(state, ',' order by offer_title) from public.platform_transactions(p_pet_id => pg_temp.id('pet'))), 'redeemed,claimed', 'transactions of one pet');
select is((select count(*)::int from public.platform_transactions(p_pet_id => pg_temp.id('stray'))), 0, 'another pet has none');
select is((select count(*)::int from public.platform_transactions(p_organization_id => pg_temp.id('shop'))), 2, 'the earlier filters still work');

-- A business says the use was wrong.
reset role;
insert into public.business_report_events(organization_id, month, kind, redemption_id, note, actor_id)
values (pg_temp.id('shop'), date_trunc('month', now())::date, 'disputed', pg_temp.id('r1'), 'Not our customer', '10000000-0000-0000-0000-000000000006');
set local role authenticated;
select is((select look_reasons from public.platform_pets(p_pet_id => pg_temp.id('pet'))), array['support_open', 'use_disputed'], 'an open dispute flags the pet');
select results_eq($$select d ->> 'note', (d ->> 'open')::boolean, d ->> 'outcome' from jsonb_array_elements(pg_temp.rec('disputes')) d$$,
  $$values ('Not our customer'::text, true, null::text)$$, 'and is on its record');
reset role;
insert into public.business_report_events(organization_id, month, kind, redemption_id, note, actor_id)
values (pg_temp.id('shop'), date_trunc('month', now())::date, 'dispute_rejected', pg_temp.id('r1'), 'Checked', '10000000-0000-0000-0000-000000000005');
set local role authenticated;
select is((select look_reasons from public.platform_pets(p_pet_id => pg_temp.id('pet'))), array['support_open'], 'a decided dispute no longer flags it');
select is(pg_temp.rec('disputes') -> 0 ->> 'outcome', 'rejected', 'and shows the decision');

-- A recorded pledge and its status. Recorded by hand, with the switch open for this test only.
reset role;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'QA, rolled back');
insert into public.donation_intents(guardian_id, partner_organization_id, source_type, source_id, amount_minor, currency_code, status, redemption_id)
values ('10000000-0000-0000-0000-000000000001', pg_temp.id('shop'), 'redemption', pg_temp.id('r1'), 150, 'USD', 'accrued', pg_temp.id('r1'));
set local role authenticated;
select results_eq($$select (p ->> 'amount_minor')::int, p ->> 'status', (p ->> 'reversed')::boolean from jsonb_array_elements(pg_temp.rec('pledges')) p$$,
  $$values (150, 'accrued'::text, false)$$, 'a recorded pledge shows its amount and status');

-- A card that no longer stands, a use that was undone, and a closed case.
select public.reverse_redemption(pg_temp.id('r1'), 'Wrong item');
reset role;
update public.support_tickets set status = 'resolved', resolved_at = now() where subject like 'AP about%';
update public.pawsport_certificates set status = 'revoked', revoked_at = now(), revoke_reason = 'QA' where pet_id = pg_temp.id('pet');
set local role authenticated;
select results_eq(format('select card_state, redeemed_count, reversed_count, open_case_count, case_count, look_reasons from public.platform_pets(p_pet_id => %L)', pg_temp.id('pet')),
  $$values ('stopped'::text, 0, 1, 0, 2, '{}'::text[])$$, 'the list follows');

select * from finish();
rollback;

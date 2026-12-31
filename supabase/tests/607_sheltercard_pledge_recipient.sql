-- #607 (D-059 row 6): the pledge goes to the shelter on the pet's ShelterCARD,
-- waits in its name until it can receive, and falls back to the business's choice.
-- Synthetic data; all rolled back. Personas (seed): Guardian 10..01, admin 10..05,
-- shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('60760000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'R607 Shop', 'active', false),
  ('60760000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', 'R607 Card Shelter', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('60760000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select '60760000-0000-4000-8000-000000000001', s, 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from unnest(array['pets', 'people']) s;
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where status = 'active' and guardian_id = '10000000-0000-0000-0000-000000000001';

create temp table t(k text primary key, id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
create function pg_temp.month() returns date language sql as $$ select date_trunc('month', pg_temp.today())::date $$;
-- A pet of Guardian 1, with a verified adoption (and so a ShelterCARD) when a shelter is named.
create function pg_temp.pet(p_k text, p_shelter text, p_org uuid default null) returns void language plpgsql as $$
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
create function pg_temp.publish(p_k text, p_side text) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('60760000-0000-4000-8000-000000000001', p_side,
    '{"title":"Reward","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
      "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t select p_k, offer_id from public.offer_versions where id = v;
end $$;
-- Guardian 1 claims and the shop owner uses the code. Returns who gets the pledge.
create function pg_temp.reward(p_k text, p_offer text, p_pet text default null) returns text language plpgsql as $$
declare v_code text; v_claim uuid;
begin
  perform pg_temp.act(1);
  select claim_id, redeem_code into v_claim, v_code from public.claim_structured_offer(pg_temp.id(p_offer), pg_temp.id(p_pet));
  perform pg_temp.act(6);
  perform * from public.validate_redemption_code(v_code);
  insert into t select p_k, public.confirm_redemption(v_code);
  return pg_temp.recipient(p_k);
end $$;
create function pg_temp.recipient(p_redemption text) returns text language sql security definer as $$
  select d.public_name || '/' || coalesce(d.organization_id::text, 'no organization') || '/' || d.eligibility_status
  from public.donation_intents di join public.donation_recipients d on d.id = di.recipient_id where di.redemption_id = pg_temp.id(p_redemption) $$;
create function pg_temp.statement(p_month date, p_name text) returns text language sql as $$
  select concat_ws(' ', settlement_status, accrued_minor, carried_in_minor, statement_minor, outstanding_minor, coalesce(due_on::text, 'no date'))
  from public.partner_giveback_statement('60760000-0000-4000-8000-000000000001', p_month) where recipient_name = p_name $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select pg_temp.pet('org_pet', 'Old Shelter Name', '60760000-0000-4000-8000-000000000002');
select pg_temp.pet('name_pet', 'R607  Little rescue');
select pg_temp.pet('known_pet', 'r607 known rescue');
select pg_temp.pet('twin_pet', 'R607 Twin Rescue');
select pg_temp.pet('plain_pet', null);
select pg_temp.pet('revoked_pet', 'R607 Card Shelter', '60760000-0000-4000-8000-000000000002');
update public.pawsport_certificates set status = 'revoked', revoked_at = now(), revoke_reason = 'QA' where pet_id = pg_temp.id('revoked_pet');

set local role authenticated;
select pg_temp.act(5);
insert into t select 'choice', public.record_giveback_recipient(null, '{"public_name":"R607 Business Choice","ein":"38-0000000","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01"}');
insert into t select 'known', public.record_giveback_recipient(null, '{"public_name":"R607 Known Rescue","ein":"38-0000001","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01","organization_id":"60760000-0000-4000-8000-000000000001"}');
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
select ('60760000-0000-4000-8000-00000000001' || n)::uuid, '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', 'R607 Twin Rescue', 'active', false from generate_series(1, 2) n;
insert into public.donation_recipients(organization_id, public_name)
select ('60760000-0000-4000-8000-00000000001' || n)::uuid, 'R607 Twin Rescue' from generate_series(1, 2) n;
set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('pets', 'pets');
select pg_temp.publish('people', 'people');
-- The offers were live first: with pledges on, an offer needs a pledge to go live.
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open, reason) values (true, 'pgTAP');
set local role authenticated;
insert into t select 'pledge', public.create_partner_giveback_commitment('60760000-0000-4000-8000-000000000001', jsonb_build_object(
  'donation_recipient_id', pg_temp.id('choice'), 'amount_minor', '500', 'monthly_cap_minor', '10000', 'starts_on', pg_temp.today() - 60, 'ends_on', pg_temp.today() + 90));
select public.set_partner_contribution_commitment_state(pg_temp.id('pledge'), 'active', 'QA');

-- Who receives ------------------------------------------------------------------------------------
select is(pg_temp.reward('r_plain', 'pets', 'plain_pet'), 'R607 Business Choice/no organization/eligible', 'without a ShelterCARD the business''s choice receives');
select is(pg_temp.reward('r_org', 'pets', 'org_pet'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/pending',
  'the shelter on the card comes first, even before it can receive');
select is(pg_temp.reward('r_org2', 'pets', 'org_pet'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/pending', 'a second reward goes to the same shelter');
select is(pg_temp.reward('r_name', 'pets', 'name_pet'), 'R607 Little rescue/no organization/pending', 'a shelter known only by name is recorded by name');
select is(pg_temp.reward('r_known', 'pets', 'known_pet'), 'R607 Known Rescue/60760000-0000-4000-8000-000000000001/eligible', 'a name with one known recipient uses it');
select is(pg_temp.reward('r_twin', 'pets', 'twin_pet'), 'R607 Twin Rescue/no organization/pending', 'two recipients with one name are never guessed between');
select is(pg_temp.reward('r_revoked', 'pets', 'revoked_pet'), 'R607 Business Choice/no organization/eligible', 'a revoked card names no shelter');
-- A Human offer keeps no pet: the pet whose adoption proved the claim counts.
set local role postgres;
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where guardian_id = '10000000-0000-0000-0000-000000000001' and pet_id not in (pg_temp.id('org_pet'), pg_temp.id('plain_pet'));
set local role authenticated;
select is(pg_temp.reward('r_human', 'people'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/pending', 'a Human offer follows the card that proved the claim');
set local role postgres;
select is((select count(*)::integer from public.donation_recipients where organization_id = '60760000-0000-4000-8000-000000000002'), 1, 'one recipient row per shelter');
select results_eq($$select e.metadata->>'recipient_source', di.designated_recipient_organization_id from public.donation_intents di
    join public.economic_events e on e.id = di.economic_event_id where di.redemption_id in (pg_temp.id('r_plain'), pg_temp.id('r_org')) order by 1$$,
  $$values ('business_choice'::text, null::uuid), ('sheltercard'::text, '60760000-0000-4000-8000-000000000002'::uuid)$$, 'the ledger says why this shelter receives');
insert into t(k, id) select 'card_shelter', id from public.donation_recipients where organization_id = '60760000-0000-4000-8000-000000000002';
select is(private.recipient_receiving_at(pg_temp.id('card_shelter'), now()), false, 'a pending shelter cannot receive');
select is(private.recipient_receiving_at(pg_temp.id('choice'), now()), true, 'an authorized one can');

-- Waiting -----------------------------------------------------------------------------------------
-- One more reward, dated last month.
insert into public.redemptions(offer_id, offer_version_id, guardian_id, pet_id, partner_organization_id, status, confirmed_at, confirmed_by)
select o.id, o.current_version_id, '10000000-0000-0000-0000-000000000001', pg_temp.id('org_pet'), o.organization_id, 'confirmed',
  (pg_temp.month()::timestamp - interval '3 days') at time zone 'America/Detroit', '10000000-0000-0000-0000-000000000006'
from public.offers o where o.id = pg_temp.id('pets');
set local role authenticated;
select pg_temp.act(6);
select is(pg_temp.statement((pg_temp.month() - interval '1 month')::date, 'R607 Card Shelter'), 'waiting_for_shelter 500 0 500 0 no date', 'last month waits and is not due');
select is(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'), 'waiting_for_shelter 1500 500 2000 0 no date', 'this month waits too, with last month carried in');
select is(pg_temp.statement(pg_temp.month(), 'R607 Business Choice'),
  'due 1000 0 1000 1000 ' || ((pg_temp.month() + interval '1 month')::date + 9), 'the business''s choice is due on the 10th as before');
create function pg_temp.pay(p_recipient text, p_amount text) returns uuid language sql as $$
  select public.record_giveback_payment('60760000-0000-4000-8000-000000000001', jsonb_build_object('donation_recipient_id', pg_temp.id(p_recipient),
    'statement_month', pg_temp.month(), 'amount_minor', p_amount, 'paid_on', pg_temp.today(), 'evidence_reference', 'QA')) $$;
select throws_ok($$select pg_temp.pay('card_shelter', '500')$$, '23514', 'This shelter cannot receive gifts yet. The pledge stays recorded in its name.', 'no payment can be recorded for a waiting shelter');
select throws_ok($$select public.create_partner_giveback_commitment('60760000-0000-4000-8000-000000000001', jsonb_build_object('donation_recipient_id', pg_temp.id('card_shelter'),
  'amount_minor', '500', 'monthly_cap_minor', '500', 'starts_on', pg_temp.today(), 'ends_on', pg_temp.today()))$$, '42501', 'Recipient has not authorized give-back gifts', 'nor can a business choose it');
select is((select count(*)::integer from public.list_giveback_recipients() where public_name in ('R607 Card Shelter', 'R607 Little rescue')), 0, 'or see it in the list');
select is((public.partner_giveback_totals('60760000-0000-4000-8000-000000000001')->>'pledged_minor')::integer, 4500, 'waiting pledges count as pledged');

-- The shelter agrees in writing: the waiting amount falls due with this month.
select pg_temp.act(5);
select lives_ok($$select public.record_giveback_recipient(pg_temp.id('card_shelter'), '{"public_name":"R607 Card Shelter","ein":"38-0000002","eligibility_status":"eligible",
  "authorization_reference":"QA","ag_registration_checked_on":"2026-12-01","organization_id":"60760000-0000-4000-8000-000000000002"}')$$, 'the shelter is authorized');
select pg_temp.act(6);
select is(pg_temp.statement((pg_temp.month() - interval '1 month')::date, 'R607 Card Shelter'), 'waiting_for_shelter 500 0 500 0 no date', 'last month''s closed statement does not change');
select is(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'),
  'due 1500 500 2000 2000 ' || ((pg_temp.month() + interval '1 month')::date + 9), 'everything that waited is due with this month');
select lives_ok($$select pg_temp.pay('card_shelter', '2000')$$, 'and can be paid, though the business never chose this shelter');
select is(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'),
  'due 1500 500 2000 0 ' || ((pg_temp.month() + interval '1 month')::date + 9), 'which settles it');

-- Reversals: a paid pledge stays with that shelter; an unpaid one comes off.
select public.reverse_redemption(pg_temp.id('r_org'), 'Full refund');
select public.reverse_redemption(pg_temp.id('r_plain'), 'Full refund');
set local role postgres;
select results_eq($$select redemption_id, status from public.donation_intents where redemption_id in (pg_temp.id('r_org'), pg_temp.id('r_plain')) order by status$$,
  $$values (pg_temp.id('r_org'), 'accrued'::text), (pg_temp.id('r_plain'), 'cancelled'::text)$$, 'a paid pledge stays, an unpaid one is cancelled');
set local role authenticated;
select is(split_part(pg_temp.statement(pg_temp.month(), 'R607 Business Choice'), ' ', 4), '500', 'the statement drops the unpaid one');
select throws_ok($$select private.recipient_for_shelter(null, 'x')$$, '42501', null, 'no API role can open a recipient');
select throws_ok($$select private.sheltercard_recipient(null, null)$$, '42501', null, 'or resolve one');

-- Suspended, then authorized again ----------------------------------------------------------------
-- The card's shelter could receive from last month until now, and one $5 pledge is unpaid.
create function pg_temp.set_status(p_k text, p_status text, p_more jsonb default '{}') returns uuid language sql as $$
  select public.record_giveback_recipient(pg_temp.id(p_k), jsonb_build_object('public_name', 'R607 Card Shelter', 'ein', '38-0000002', 'eligibility_status', p_status,
    'authorization_reference', 'QA', 'ag_registration_checked_on', '2026-12-01', 'organization_id', '60760000-0000-4000-8000-000000000002') || p_more) $$;
select pg_temp.act(1);
select is(pg_temp.reward('r_before', 'pets', 'org_pet'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/eligible', 'a pledge while it can receive');
select is(split_part(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'), ' ', 1), 'due', 'is due');
select pg_temp.act(5);
select pg_temp.set_status('card_shelter', 'suspended');
select is(pg_temp.reward('r_suspended', 'pets', 'org_pet'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/suspended', 'while it is suspended the pledge is still recorded in its name');
select is(split_part(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'), ' ', 1), 'waiting_for_shelter', 'but waits');
set local role postgres;
update private.giveback_receiving_periods set starts_at = now() - interval '80 days', ends_at = now() - interval '40 days' where recipient_id = pg_temp.id('card_shelter');
set local role authenticated;
select throws_ok($$select pg_temp.pay('card_shelter', '500')$$, '23514', 'This shelter cannot receive gifts yet. The pledge stays recorded in its name.', 'and cannot be paid');
select lives_ok($$select public.record_giveback_payment('60760000-0000-4000-8000-000000000001', jsonb_build_object('donation_recipient_id', pg_temp.id('card_shelter'),
  'statement_month', pg_temp.month(), 'amount_minor', '100', 'paid_on', pg_temp.today() - 50, 'evidence_reference', 'QA'))$$, 'a gift made before the suspension can still be recorded');
select pg_temp.act(5);
select pg_temp.set_status('card_shelter', 'eligible');
select pg_temp.act(6);
select is(split_part(pg_temp.statement(pg_temp.month(), 'R607 Card Shelter'), ' ', 1), 'due', 'once authorized again, what waited is due');

-- One row per shelter, and nobody guesses between two with one name --------------------------------
select pg_temp.act(5);
select throws_ok($$select pg_temp.set_status(null, 'eligible')$$, '23514', 'This shelter already has a recipient record. Update that record.', 'an administrator cannot open a second row for an organization');
select throws_ok($$select public.record_giveback_recipient(null, '{"public_name":"r607 little RESCUE"}')$$, '23514', 'This shelter already has a recipient record. Update that record.', 'or for a waiting name');
select results_eq($$select eligibility_status, can_receive, name_shared, pledged_minor from public.admin_giveback_recipients() where public_name in ('R607 Little rescue', 'R607 Twin Rescue') and organization_id is null order by public_name$$,
  $$values ('pending'::text, false, false, 500::bigint), ('pending'::text, false, true, 500::bigint)$$, 'an administrator sees which rows hold waiting pledges');
select lives_ok($$select public.record_giveback_recipient(null, '{"public_name":"R607 Little Rescue","ein":"38-2222222","eligibility_status":"eligible","authorization_reference":"QA",
  "ag_registration_checked_on":"2026-12-01","separate_shelter":true}')$$, 'a different shelter with the same name can be added on purpose');
set local role postgres;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('name_pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 year', 'onboarding');
set local role authenticated;
select is(pg_temp.reward('r_shared', 'pets', 'name_pet'), 'R607 Little rescue/no organization/pending', 'a card with that name then waits, though one of them can receive');
select is(pg_temp.reward('r_shared2', 'pets', 'name_pet'), 'R607 Little rescue/no organization/pending', 'and so does the next');
set local role postgres;
select is((select count(*)::integer from public.donation_recipients where private.normalized_shelter_name(public_name) = 'r607 little rescue'), 3, 'on one row for the shared name');
select throws_ok($$insert into public.donation_recipients(organization_id, public_name) values ('60760000-0000-4000-8000-000000000002', 'R607 Second Row')$$, '23505', null, 'the table allows one row per organization');
insert into public.donation_recipients(public_name) values ('R607 Later Linked');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values ('60760000-0000-4000-8000-000000000021', '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', 'R607 Later Linked', 'active', false);
select is(private.recipient_for_shelter('60760000-0000-4000-8000-000000000021', null), (select id from public.donation_recipients where public_name = 'R607 Later Linked'),
  'a shelter that joined later uses the one row with its name');
set local role authenticated;
select pg_temp.act(6);
select throws_ok($$select * from public.admin_giveback_recipients()$$, '42501', 'Platform administrator required', 'a business cannot read the recipient list');
set local role postgres;

-- An older pledge under $1 can still be cancelled by a reversal.
alter table public.donation_intents drop constraint donation_intents_minimum_pledge;
update public.donation_intents set amount_minor = 50 where redemption_id = pg_temp.id('r_shared');
alter table public.donation_intents add constraint donation_intents_minimum_pledge
  check (redemption_id is null or amount_minor>=100 or status in ('cancelled','converted','expired')) not valid;
set local role authenticated;
select lives_ok($$select public.reverse_redemption(pg_temp.id('r_shared'), 'Full refund')$$, 'an older pledge under $1 does not block a reversal');
set local role postgres;
select lives_ok($$set constraints all immediate$$, 'every deferred check passes');

-- Which shelter a name means ------------------------------------------------------------------------
create function pg_temp.shelter(p_n integer, p_name text, p_status text) returns uuid language sql as $$
  insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
  values (('60760000-0000-4000-8000-0000000000' || p_n)::uuid, '10000000-0000-0000-0000-000000000005', 'shelter', 'shelter', p_name, p_status::public.record_status, false) returning id $$;
insert into t(k, id) select 'pair1', pg_temp.shelter(31, 'R607 Pair', 'active');
insert into t(k, id) select 'pair2', pg_temp.shelter(32, 'R607 Pair', 'active');
insert into t(k, id) select 'pair_row', private.recipient_for_shelter(pg_temp.id('pair1'), null);
insert into t(k, id) select 'pair_name', private.recipient_for_shelter(null, 'r607  pair');
select isnt(pg_temp.id('pair_name'), pg_temp.id('pair_row'), 'a name two shelters have is not guessed, though only one has a row');
select is((select recipient_id from private.unresolved_shelter_names where normalized_name = 'r607 pair'), pg_temp.id('pair_name'), 'an administrator sees that it is shared');
select is(private.recipient_for_shelter(null, 'R607 Pair'), pg_temp.id('pair_name'), 'the next card waits on the same row');
insert into t(k, id) select 'solo', pg_temp.shelter(33, 'R607 Solo', 'active');
insert into t(k, id) select 'solo_row', private.recipient_for_shelter(null, 'R607 Solo');
select is(private.recipient_for_shelter(pg_temp.id('solo'), null), pg_temp.id('solo_row'), 'the one shelter with a name takes over its row');
select is((select organization_id from public.donation_recipients where id = pg_temp.id('solo_row')), pg_temp.id('solo'), 'and the row now says so');
select pg_temp.shelter(34, 'R607 Solo', 'submitted');
select is(array[private.recipient_for_shelter(pg_temp.id('solo'), null), private.recipient_for_shelter(null, 'R607 Solo')],
  array[pg_temp.id('solo_row'), pg_temp.id('solo_row')], 'a registration nobody reviewed moves nothing');
select is(private.recipient_for_shelter(null, ' Unknown  shelter '), null, 'a card without a shelter leaves it to the business');

-- The business's shelter cannot receive now: only a card's shelter gets a pledge.
update public.donation_recipients set eligibility_status = 'suspended' where id in
  (select donation_recipient_id from public.partner_contribution_commitments where partner_organization_id = '60760000-0000-4000-8000-000000000001');
set local role authenticated;
select is(pg_temp.reward('r_choice_suspended', 'pets', 'org_pet'), 'R607 Card Shelter/60760000-0000-4000-8000-000000000002/eligible', 'the card''s shelter still gets its pledge');
select is((select count(*)::integer from public.public_offer_giveback(pg_temp.id('pets'))), 0, 'though the offer promises none');
select pg_temp.act(1);
select throws_ok($$select pg_temp.reward('r_none', 'pets', 'plain_pet')$$, '23514', 'Pick the shelter that receives this offer''s pledge',
  'and without a card the Guardian picks the shelter before getting a code');
set local role postgres;

select * from finish();
rollback;

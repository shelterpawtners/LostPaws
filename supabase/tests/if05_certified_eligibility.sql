-- IF-05 (#253, #311): certified eligibility at claim time (D-045).
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): A 10..01, B 10..02, admin 10..05, business owner 10..06.
-- Pets (A primary): Bella (verified; B co-Guardian), Rex (no record), Milo (revoked),
-- Luna (transferred to A today), Daisy (verified, then reported deceased).
-- Penny (Guardian 10..03's only pet: verified, then reported deceased).
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'IF05 Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d500000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d500000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2d500000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.pets(id, created_by, name, species) values
  ('6f000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Bella', 'dog'),
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001', 'Rex', 'dog'),
  ('6f000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000001', 'Milo', 'cat'),
  ('6f000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000002', 'Luna', 'cat'),
  ('6f000000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000001', 'Daisy', 'dog'),
  ('6f000000-0000-4000-8000-000000000006', '10000000-0000-0000-0000-000000000003', 'Penny', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  ('6f000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding'),
  ('6f000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', now() - interval '1 year', 'invitation'),
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding'),
  ('6f000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding'),
  ('6f000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 hour', 'transfer'),
  ('6f000000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding'),
  ('6f000000-0000-4000-8000-000000000006', '10000000-0000-0000-0000-000000000003', 'primary', 'active', now() - interval '2 years', 'onboarding');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, ended_at, end_reason) values
  ('6f000000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000002', 'primary', 'ended', now() - interval '2 years', 'onboarding',
   now() - interval '1 hour', 'transferred');
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at) values
  ('6f000000-0000-4000-8000-000000000001', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day'),
  ('6f000000-0000-4000-8000-000000000004', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day'),
  ('6f000000-0000-4000-8000-000000000005', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day'),
  ('6f000000-0000-4000-8000-000000000006', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day');
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at, record_status, revoked_at, revoke_reason) values
  ('6f000000-0000-4000-8000-000000000003', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day', 'revoked', now(), 'test');

create temp table t_ids(k text primary key, v uuid);
create temp table t_codes(k text primary key, code text);
grant all on t_ids, t_codes to authenticated, anon;

create function pg_temp.publish(p_k text, p_side text, p_draft jsonb) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('2d500000-0000-4000-8000-000000000001', p_side,
    case when p_draft ? 'ends_at' then p_draft else p_draft || '{"open_ended":true}' end);
  insert into t_ids values (p_k, (select offer_id from public.offer_versions where id = v));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
grant execute on function pg_temp.publish(text, text, jsonb) to authenticated;
create function pg_temp.o(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
grant execute on function pg_temp.o(text) to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select pg_temp.publish('gv', 'pets', '{"title":"Bath day","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
  "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select pg_temp.publish('co', 'pets', '{"title":"Adopter gift","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"certified_only",
  "benefits":{"certified":{"kind":"free_item","reward_quantity":1,"free_item_label":"Treat"}}}');
select pg_temp.publish('perpet', 'pets', '{"title":"Once per pet","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value","per_pet_limit":1,
  "benefits":{"standard":{"kind":"percent_off","percent_bps":500},"certified":{"kind":"percent_off","percent_bps":1000}}}');
select pg_temp.publish('ppl', 'people', '{"title":"Family dinner","summary":"S","terms":"T","redemption_instructions":"Ask",
  "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
  "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');

-- Daisy dies ten days ago (reported now, after the adoption was verified).
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select death_record_id from public.report_pet_death('6f000000-0000-4000-8000-000000000005', current_date - 10);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select death_record_id from public.report_pet_death('6f000000-0000-4000-8000-000000000006', current_date - 10);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
set constraints all immediate;

-- Privileges ------------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.preview_offer_claim(uuid)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.preview_offer_claim(uuid)', 'EXECUTE'),
  'only signed-in callers preview a claim');
select ok(not has_function_privilege('anon', 'public.review_shelter_confirmation(uuid,text,text,text,uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.approve_shelter_contact(text,text,text,uuid,text)', 'EXECUTE')
      and not has_function_privilege('anon', 'public.revoke_shelter_contact(uuid,text)', 'EXECUTE'),
  'anonymous callers cannot use the shelter contact commands');

-- Preview: one row per pet, plus an unclaimable row without a pet (RO-09) ------------------------------
select set_eq($$select coalesce(pet_id::text, 'none') as p, coalesce(tier, '-') as t, reason, claimable from public.preview_offer_claim(pg_temp.o('gv'))$$,
  $$values ('none', '-', 'pet_required', false),
           ('6f000000-0000-4000-8000-000000000001', 'certified', 'certified', true),
           ('6f000000-0000-4000-8000-000000000002', 'standard', 'not_verified', true),
           ('6f000000-0000-4000-8000-000000000003', 'standard', 'verification_revoked', true),
           ('6f000000-0000-4000-8000-000000000004', 'standard', 'transfer_pause', true),
           ('6f000000-0000-4000-8000-000000000005', '-', 'pets_side_after_death', false),
           ('30000000-0000-0000-0000-000000000001', 'standard', 'demo_mismatch', true)$$,
  'the preview gives each pet its tier and reason (E1, E7, E8, demo isolation)');
select is((select benefit->>'percent_bps' from public.preview_offer_claim(pg_temp.o('gv')) where pet_id = '6f000000-0000-4000-8000-000000000001'),
  '2000', 'the preview shows the certified benefit');
select ok((select certified_hold_until between now() + interval '29 days' and now() + interval '30 days'
           from public.preview_offer_claim(pg_temp.o('gv')) where pet_id = '6f000000-0000-4000-8000-000000000004'),
  'a transfer pause gives its end date (30 days after the transfer)');
select set_eq($$select coalesce(pet_id::text, 'none') as p, coalesce(tier, '-') as t, reason, claimable from public.preview_offer_claim(pg_temp.o('co'))
           where pet_id is null or pet_id in ('6f000000-0000-4000-8000-000000000001', '6f000000-0000-4000-8000-000000000002')$$,
  $$values ('none', '-', 'pet_required', false),
           ('6f000000-0000-4000-8000-000000000001', 'certified', 'certified', true),
           ('6f000000-0000-4000-8000-000000000002', '-', 'not_verified', false)$$,
  'a certified-only offer needs a certified pet');
select results_eq($$select pet_id, tier, reason from public.preview_offer_claim(pg_temp.o('ppl'))$$,
  $$values (null::uuid, 'certified'::text, 'certified'::text)$$, 'a People offer has one row, for the account (RO-09)');
set local role postgres;
select is((select t.reason || '/' || t.basis || '/' || t.transition_through::text
           from private.if05_certification('6f000000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000001', 'people', false) t),
  'compassionate_transition/compassionate_transition/' || ((current_date - 10 + interval '1 year')::date - 1)::text,
  'during the transition year a People offer keeps the certified tier, with its last day (E7)');
set local role authenticated;

-- Claims ----------------------------------------------------------------------------------------------
insert into t_codes select 'bella', redeem_code from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000001',
  null, (select current_version_id from public.offers where id = pg_temp.o('gv')), 'certified');
set constraints all immediate;
select is((select count(*)::integer from t_codes where k = 'bella'), 1, 'Guardian A claims the certified tier for Bella');
select results_eq($$select tier_applied, benefit->>'percent_bps' from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000002')$$,
  $$values ('standard'::text, '1000'::text)$$, 'a pet without a verified adoption gets the standard tier');
select results_eq($$select tier_applied from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000004')$$,
  $$values ('standard'::text)$$, 'the transfer pause applies the standard tier');
select results_eq($$select tier_applied from public.claim_structured_offer(pg_temp.o('gv'), '30000000-0000-0000-0000-000000000001')$$,
  $$values ('standard'::text)$$, 'a demo pet never certifies a real offer');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000001', null, null, 'standard')$$,
  '23514', 'Your benefit for this offer changed. Review it before claiming.', 'a tier different from the accepted preview is refused');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000001', null,
    '00000000-0000-4000-8000-000000000000')$$,
  '23514', 'This offer changed. Review it before claiming.', 'a version different from the accepted preview is refused');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000001', null, null, 'gold')$$,
  '22023', 'Expected tier must be standard or certified', 'an unknown expected tier is invalid');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('co'))$$,
  '23514', 'Choose a pet to claim this offer', 'a certified-only claim names the pet (E5)');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('co'), '6f000000-0000-4000-8000-000000000002')$$,
  '23514', 'This offer is for adopted shelter pets', 'a certified-only offer refuses a pet without verification');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('co'), '6f000000-0000-4000-8000-000000000005')$$,
  '23514', 'This pet cannot be used for this offer', 'Pets offers stop after a death (E7)');
select results_eq($$select tier_applied, benefit->>'percent_bps', pet_id from public.claim_structured_offer(pg_temp.o('ppl'))$$,
  $$values ('certified'::text, '2000'::text, null::uuid)$$, 'a People claim belongs to the account and keeps no pet (RO-09)');
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), '6f000000-0000-4000-8000-000000000001')$$,
  'Guardian A uses Bella''s once-per-pet offer');

-- Co-Guardian B (E4, E8)
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select results_eq($$select tier_applied from public.claim_structured_offer(pg_temp.o('co'), '6f000000-0000-4000-8000-000000000001')$$,
  $$values ('certified'::text)$$, 'a co-Guardian claims the certified tier for the pet');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), '6f000000-0000-4000-8000-000000000001')$$,
  '23514', 'Per-pet claim limit reached', 'per-pet limits count across all the pet''s Guardians');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('gv'), '6f000000-0000-4000-8000-000000000002')$$,
  '42501', 'Pet is not under your guardianship', 'another Guardian''s pet is still refused');
set constraints all immediate;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select results_eq($$select tier_applied, benefit->>'percent_bps' from public.claim_structured_offer(pg_temp.o('ppl'))$$,
  $$values ('certified'::text, '2000'::text)$$, 'a People offer keeps the certified tier during the transition');

-- Evidence (private; read as the database owner)
set local role postgres;
select results_eq($$select e.tier_applied, e.eligibility_basis, e.adoption_record_id = r.id, e.transition_id is null
  from public.offer_claim_evidence_snapshots e join public.offer_claims c on c.id = e.claim_id
  join public.pet_adoption_records r on r.pet_id = c.pet_id and r.record_status = 'verified'
  where c.offer_id = pg_temp.o('gv') and c.pet_id = '6f000000-0000-4000-8000-000000000001'$$,
  $$values ('certified'::text, 'adoption_record'::text, true, true)$$, 'a certified claim records its adoption record');
select results_eq($$select e.eligibility_basis, e.transition_id = t.id
  from public.offer_claim_evidence_snapshots e join public.offer_claims c on c.id = e.claim_id
  join public.pet_compassionate_transitions t on t.guardian_id = c.guardian_id and t.pet_id = '6f000000-0000-4000-8000-000000000006'
  where c.offer_id = pg_temp.o('ppl') and c.guardian_id = '10000000-0000-0000-0000-000000000003'$$,
  $$values ('compassionate_transition'::text, true)$$, 'a transition claim records its transition');
select is((select count(*)::integer from public.offer_claim_evidence_snapshots e join public.offer_claims c on c.id = e.claim_id
           where c.pet_id in ('6f000000-0000-4000-8000-000000000002', '6f000000-0000-4000-8000-000000000004')
             and (e.eligibility_basis <> 'standard' or e.adoption_record_id is not null)), 0,
  'standard claims record no certification');
select throws_ok($$insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, eligibility_basis)
  select c.id, c.offer_id, c.offer_version_id, o.organization_id, o.market_side, 'certified', b.id, 'all', 'standard'
  from public.offer_claims c join public.offers o on o.id = c.offer_id
  join public.offer_version_benefits b on b.offer_version_id = c.offer_version_id and b.tier = 'certified'
  where c.offer_id = pg_temp.o('gv') limit 1$$,
  '23514', null, 'evidence cannot record a certified tier without its basis');

-- Business view (E9) ----------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select tier_applied, certified_shelter_pet, benefit->>'percent_bps'
  from public.validate_redemption_code((select code from t_codes where k = 'bella'))$$,
  $$values ('certified'::text, true, '2000'::text)$$, 'the business sees only the recorded tier, benefit and certified flag');

-- Revocation affects new claims only (E6, founder decision A) -------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select * from public.revoke_pet_adoption_record((select id from public.pet_adoption_records
  where pet_id = '6f000000-0000-4000-8000-000000000001' and record_status = 'verified'), 'Papers did not match')$$,
  'an administrator revokes Bella''s adoption record');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select status from public.offer_claims where offer_id = pg_temp.o('gv') and pet_id = '6f000000-0000-4000-8000-000000000001'),
  'claimed', 'the open certified claim stays valid');
select is((select tier || '/' || reason from public.preview_offer_claim(pg_temp.o('gv')) where pet_id = '6f000000-0000-4000-8000-000000000001'),
  'standard/verification_revoked', 'new claims for that pet get the standard tier');

-- At most four co-Guardians (E8) ----------------------------------------------------------------------
set local role postgres;
select lives_ok($$insert into public.guardianships(pet_id, guardian_id, relationship, status, start_reason) values
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', 'invitation'),
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'co_guardian', 'active', 'invitation'),
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000004', 'co_guardian', 'active', 'invitation'),
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000007', 'co_guardian', 'active', 'invitation')$$,
  'a pet can have four co-Guardians');
select throws_ok($$insert into public.guardianships(pet_id, guardian_id, relationship, status, start_reason) values
  ('6f000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'co_guardian', 'active', 'invitation')$$,
  '23514', 'A pet can have at most four co-Guardians', 'a fifth co-Guardian is refused');

-- Shelter contacts (E2) -------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.approve_shelter_contact('email', 'adopt@huron.example', 'Huron Valley Humane')$$,
  '42501', 'Administrator authority is required', 'only administrators approve shelter contacts');
insert into t_ids values ('req_rex', public.request_adoption_verification('6f000000-0000-4000-8000-000000000002', 'Huron Valley Humane',
  'Sam', 'Adopt@Huron.example', null, null, 'Rex', '2023-03-01'));
set local role postgres;
create temp table t_tok(k text primary key, token text);
grant all on t_tok to anon, authenticated;
insert into t_tok select 'rex', responder_token from public.issue_adoption_verification_token(pg_temp.o('req_rex'));
select public.record_adoption_verification_delivery(pg_temp.o('req_rex'), true);
set local role anon;
select public.respond_to_adoption_verification((select token from t_tok where k = 'rex'), true, '2023-03-01', 'Jordan', null, null);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.pet_adoption_records where pet_id = '6f000000-0000-4000-8000-000000000002'), 0,
  'a confirmation from an unapproved contact does not certify');
select is((select reason from public.preview_offer_claim(pg_temp.o('gv')) where pet_id = '6f000000-0000-4000-8000-000000000002'),
  'verification_pending', 'the Guardian sees that review is pending');
select is((select count(*)::integer from public.shelter_confirmation_reviews), 0, 'Guardians cannot read the review queue');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.approve_shelter_contact('domain', 'gmail.com', 'Anyone')$$,
  '23514', 'A public email domain cannot be approved; approve the exact address instead', 'public mailbox domains are never approved');
select throws_ok($$select * from public.review_shelter_confirmation((select id from public.shelter_confirmation_reviews
    where adoption_verification_request_id = pg_temp.o('req_rex')), 'reject')$$,
  '22023', 'A note is required to reject a confirmation', 'a rejection needs a note');
select is((select review_status || '/' || (adoption_record_id is not null)::text || '/' || (approved_contact_id is not null)::text
           from public.review_shelter_confirmation((select id from public.shelter_confirmation_reviews
             where adoption_verification_request_id = pg_temp.o('req_rex')), 'verify', 'Called the shelter', 'email')),
  'verified/false/true', 'an administrator accepts the confirmation and approves the contact');
select is((select match_kind || ':' || match_value from public.approved_shelter_contacts where status = 'active'),
  'email:adopt@huron.example', 'the exact address is approved, normalised');

-- Later confirmations from the approved contact need no review.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids values ('req_milo', public.request_adoption_verification('6f000000-0000-4000-8000-000000000003', 'Huron Valley Humane',
  'Sam', 'adopt@huron.example', null, null, 'Milo', '2022-01-01'));
set local role postgres;
insert into t_tok select 'milo', responder_token from public.issue_adoption_verification_token(pg_temp.o('req_milo'));
select public.record_adoption_verification_delivery(pg_temp.o('req_milo'), true);
set local role anon;
select public.respond_to_adoption_verification((select token from t_tok where k = 'milo'), true, '2022-01-01', 'Jordan', null, null);
set local role authenticated;
-- #607: neither is certified until its paperwork is approved.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.preview_offer_claim(pg_temp.o('gv'))
  where pet_id in ('6f000000-0000-4000-8000-000000000002', '6f000000-0000-4000-8000-000000000003') and tier = 'certified'), 0,
  'a shelter reply alone certifies no pet');
set local role postgres;
insert into storage.objects(bucket_id, name) values ('adoption-evidence', '10000000-0000-0000-0000-000000000001/contract.pdf');
set local role authenticated;
insert into t_ids select 'ev_' || x.k, r.evidence_review_id
from (values ('rex', '6f000000-0000-4000-8000-000000000002'::uuid), ('milo', '6f000000-0000-4000-8000-000000000003'::uuid)) x(k, pet),
  lateral public.submit_adoption_evidence(x.pet, 'Huron Valley Humane', 'adoption_contract', null,
    '10000000-0000-0000-0000-000000000001/contract.pdf') r;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select string_agg(r.review_status, ',') from (values ('ev_rex'), ('ev_milo')) x(k),
             lateral public.review_adoption_evidence(pg_temp.o(x.k), 'verify') r), 'verified,verified',
  'an administrator approves both pets'' paperwork');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select set_eq($$select pet_id::text, tier, reason from public.preview_offer_claim(pg_temp.o('gv'))
  where pet_id in ('6f000000-0000-4000-8000-000000000002', '6f000000-0000-4000-8000-000000000003')$$,
  $$values ('6f000000-0000-4000-8000-000000000002', 'certified', 'certified'),
           ('6f000000-0000-4000-8000-000000000003', 'certified', 'certified')$$,
  'both pets are certified: one reply accepted by review, one from the approved contact');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select status from public.revoke_shelter_contact((select id from public.approved_shelter_contacts where status = 'active'), 'Staff left')),
  'revoked', 'an administrator revokes an approved contact');

set local role anon;
select throws_ok($$select * from public.preview_offer_claim(pg_temp.o('gv'))$$, '42501', null, 'anonymous callers cannot preview');

select * from finish();
rollback;

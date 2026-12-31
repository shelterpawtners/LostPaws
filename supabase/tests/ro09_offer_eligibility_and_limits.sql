-- RO-09 (#582): who can claim an offer, and how limits count.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): A 10..01, B 10..02, C 10..03, business owner 10..06.
-- Pets of A: Ash (verified), Birch (no record), Cedar (archived), Dune (deceased).
-- Pets of B: Elm (no record). C has no pet.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d090000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'RO09 Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d090000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select '2d090000-0000-4000-8000-000000000001', s, 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from unnest(array['pets', 'people']) s;
-- Only the pets below are linked to these Guardians.
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where status = 'active' and guardian_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002',
                                             '10000000-0000-0000-0000-000000000003');
insert into public.pets(id, created_by, name, species) values
  ('6f090000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000001', 'Ash', 'dog'),
  ('6f090000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000001', 'Birch', 'dog'),
  ('6f090000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000001', 'Cedar', 'cat'),
  ('6f090000-0000-4000-8000-000000000004', '10000000-0000-0000-0000-000000000001', 'Dune', 'cat'),
  ('6f090000-0000-4000-8000-000000000005', '10000000-0000-0000-0000-000000000002', 'Elm', 'dog'),
  ('6f090000-0000-4000-8000-000000000006', '10000000-0000-0000-0000-000000000002', 'Fern', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
select p.id, p.created_by, 'primary', 'active', now() - interval '2 years', 'onboarding'
from public.pets p where p.id::text like '6f090000-%' and p.name <> 'Fern';
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at) values
  ('6f090000-0000-4000-8000-000000000001', 'Huron Valley Humane', 'administrator_evidence_review', now() - interval '1 day');

create temp table t_ids(k text primary key, v uuid);
create temp table t_codes(k text primary key, code text);
grant all on t_ids, t_codes to authenticated, anon;
create function pg_temp.o(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
create function pg_temp.pet(n integer) returns uuid language sql as $$ select ('6f090000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.publish(p_k text, p_side text, p_extra jsonb, p_benefits jsonb default null) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer('2d090000-0000-4000-8000-000000000001', p_side,
    '{"summary":"S","terms":"T","redemption_instructions":"Ask","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value"}'::jsonb
    || jsonb_build_object('title', 'RO09 ' || p_k, 'benefits', coalesce(p_benefits,
         '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}'::jsonb)) || p_extra);
  insert into t_ids values (p_k, (select offer_id from public.offer_versions where id = v));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
end $$;
-- Publishes a new version of a live offer with other limits.
create function pg_temp.revise(p_k text, p_changes jsonb) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id into v from public.start_structured_offer_revision(pg_temp.o(p_k));
  select draft_revision into r from public.offer_versions where id = v;
  perform public.save_structured_offer_draft(v, r, p_changes);
  select draft_revision into r from public.offer_versions where id = v;
  perform public.acknowledge_structured_offer_terms(v, r);
  select draft_revision into r from public.offer_versions where id = v;
  perform public.publish_structured_offer(v, r);
end $$;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('pets', 'pets', '{}');
select pg_temp.publish('perpet', 'pets', '{"per_pet_limit":1}');
select pg_temp.publish('twoperpet', 'pets', '{"per_pet_limit":2}');
select pg_temp.publish('account', 'pets', '{"per_guardian_limit":1}');
select pg_temp.publish('total', 'pets', '{"availability_limit":2}');
select pg_temp.publish('people', 'people', '{"per_guardian_limit":2}');
select pg_temp.publish('peoplepet', 'people', '{"per_pet_limit":1}');
select pg_temp.publish('peopleco', 'people', '{"reward_form":"certified_only"}',
  '{"certified":{"kind":"free_item","reward_quantity":1,"free_item_label":"Mug"}}');

set local role postgres;
update public.pets set record_status = 'archived' where id = pg_temp.pet(3);
set local role authenticated;
select pg_temp.act(1);
select death_record_id from public.report_pet_death(pg_temp.pet(4), current_date - 10);
set constraints all immediate;

-- Pets offers need one active, living, linked pet --------------------------------------------------
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('pets'))$$,
  '23514', 'Choose a pet to claim this offer', 'a standard pet offer cannot be claimed without a pet');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('pets'), pg_temp.pet(5))$$,
  '42501', 'Pet is not under your guardianship', 'another Guardian''s pet is refused');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('pets'), pg_temp.pet(3))$$,
  '23514', 'This pet cannot be used for this offer', 'an archived pet is refused, also for the standard benefit');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('pets'), pg_temp.pet(4))$$,
  '23514', 'This pet cannot be used for this offer', 'a deceased pet is refused, also for the standard benefit');
select is((select count(*)::integer from public.offer_claims where offer_id = pg_temp.o('pets')), 0, 'refused claims leave nothing behind');
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('pets'), pg_temp.pet(1))$$,
  $$values ('certified'::text, pg_temp.pet(1))$$, 'the verified shelter pet gets the certified benefit');
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('pets'), pg_temp.pet(2))$$,
  $$values ('standard'::text, pg_temp.pet(2))$$, 'another pet on the account is not certified by it');
select set_eq($$select coalesce(pet_id::text, 'none'), reason, claimable from public.preview_offer_claim(pg_temp.o('pets'))$$,
  $$values ('none', 'pet_required', false), (pg_temp.pet(1)::text, 'certified', true), (pg_temp.pet(2)::text, 'not_verified', true),
           (pg_temp.pet(3)::text, 'pet_inactive', false), (pg_temp.pet(4)::text, 'pets_side_after_death', false)$$,
  'the preview shows the same answers as the claim');
select pg_temp.act(3);
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('pets'))$$,
  '23514', 'Choose a pet to claim this offer', 'an account with no pet cannot claim a pet offer');

-- People offers belong to the account --------------------------------------------------------------
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('people'))$$,
  $$values ('standard'::text, null::uuid)$$, 'an account with no pet claims the standard People benefit');
select results_eq($$select pet_id, reason, claimable from public.preview_offer_claim(pg_temp.o('people'))$$,
  $$values (null::uuid, 'no_linked_pet'::text, true)$$, 'and its preview has one account row');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('peopleco'))$$,
  '23514', 'This offer is for adopted shelter pets', 'a certified-only People offer needs a qualifying pet on the account');
select pg_temp.act(1);
insert into t_codes select 'people1', redeem_code from public.claim_structured_offer(pg_temp.o('people'));
select results_eq($$select tier_applied, pet_id from public.claim_structured_offer(pg_temp.o('people'), pg_temp.pet(2))$$,
  $$values ('certified'::text, null::uuid)$$, 'a People claim keeps no pet, even when one is sent');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('people'), pg_temp.pet(1))$$,
  '23514', 'Per-user claim limit reached', 'another pet does not reset the account limit');
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('peoplepet'), pg_temp.pet(1))$$, 'a per-pet People offer is claimed once');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('peoplepet'), pg_temp.pet(2))$$,
  '23514', 'Per-user claim limit reached', 'on a People offer a per-pet limit counts per account');

-- Limits on Pets offers ----------------------------------------------------------------------------
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(1))$$, 'the first pet claims');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(1))$$,
  '23514', 'Per-pet claim limit reached', 'the same pet cannot claim again');
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(2))$$, 'a second pet has its own allowance');
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('twoperpet'), pg_temp.pet(1))$$, 'a limit of 2 per pet allows a first claim');
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('twoperpet'), pg_temp.pet(1))$$, 'and a second claim for the same pet');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('twoperpet'), pg_temp.pet(1))$$,
  '23514', 'Per-pet claim limit reached', 'and no third');
insert into t_codes select 'account1', redeem_code from public.claim_structured_offer(pg_temp.o('account'), pg_temp.pet(1));
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('account'), pg_temp.pet(2))$$,
  '23514', 'Per-user claim limit reached', 'the account limit covers every pet');

-- Remaining quantity -------------------------------------------------------------------------------
set local role anon;
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 2, 'visitors see the full quantity');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('pets')), null, 'an unlimited offer shows no quantity');
set local role authenticated;
select pg_temp.act(1);
insert into t_codes select 'total1', redeem_code from public.claim_structured_offer(pg_temp.o('total'), pg_temp.pet(1));
set local role anon;
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 2, 'a claim does not lower the quantity');

-- Limits hold across published versions ------------------------------------------------------------
set local role authenticated;
select pg_temp.act(6);
select pg_temp.revise('perpet', '{"title":"RO09 perpet v2"}');
select pg_temp.revise('account', '{"title":"RO09 account v2"}');
select pg_temp.revise('total', '{"title":"RO09 total v2"}');
select is((select version_number from public.public_structured_offers() where offer_id = pg_temp.o('total')), 2, 'the revision is live');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 2, 'an unused claim holds nothing after a revision either');
select pg_temp.act(1);
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(1))$$,
  '23514', 'Per-pet claim limit reached', 'a revision does not reset the per-pet limit');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('account'), pg_temp.pet(2))$$,
  '23514', 'Per-user claim limit reached', 'a revision does not reset the account limit');
select pg_temp.act(2);
insert into t_codes select 'total2', redeem_code from public.claim_structured_offer(pg_temp.o('total'), pg_temp.pet(5));
insert into t_codes select 'total3', redeem_code from public.claim_structured_offer(pg_temp.o('total'), pg_temp.pet(5));

-- First come, first served at the counter (#607).
create function pg_temp.use(p_k text) returns uuid language plpgsql as $$
begin
  perform * from public.validate_redemption_code((select code from t_codes where k = p_k));
  return public.confirm_redemption((select code from t_codes where k = p_k));
end $$;
select pg_temp.act(6);
select results_eq($$select claimed_count, redeemed_count, remaining_count from public.business_offer_counts('2d090000-0000-4000-8000-000000000001')
  where offer_id = pg_temp.o('total')$$, $$values (3, 0, 2)$$, 'the business sees three codes out for two uses');
insert into t_ids select 'use2', pg_temp.use('total2');
select ok((select count(*) = 1 from public.validate_redemption_code((select code from t_codes where k = 'total1'))), 'the second code passes the check while one use is left');
insert into t_ids select 'use3', pg_temp.use('total3');
select results_eq($$select claimed_count, redeemed_count, remaining_count from public.business_offer_counts('2d090000-0000-4000-8000-000000000001')
  where offer_id = pg_temp.o('total')$$, $$values (3, 2, 0)$$, 'then every use is gone');
select throws_ok($$select * from public.validate_redemption_code((select code from t_codes where k = 'total1'))$$, '23514',
  'Every use of this offer is gone, so this code cannot be used. Do not give the reward.', 'the third code is refused at the check');
select throws_ok($$select public.confirm_redemption((select code from t_codes where k = 'total1'))$$, '23514',
  'Every use of this offer is gone, so this code cannot be used. Do not give the reward.', 'and at the confirmation, though it passed an earlier check');
select pg_temp.act(2);
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('total'), pg_temp.pet(5))$$,
  '23514', 'Offer inventory is no longer available', 'nothing is left to claim');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 0, 'a used-up offer shows zero');
select pg_temp.act(6);
select pg_temp.revise('total', '{"availability_limit":1}');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 0,
  'a limit below what is already used shows zero, never less');
select pg_temp.revise('total', '{"availability_limit":2}');
select public.reverse_redemption(pg_temp.o('use3'), 'Rang up twice');
select is((select remaining_quantity from public.public_structured_offers() where offer_id = pg_temp.o('total')), 1, 'a reversal gives the use back');
select lives_ok($$select pg_temp.use('total1')$$, 'and the waiting code works');

-- Expired and reversed codes give a personal allowance back.
select pg_temp.act(1);
set local role postgres;
update public.offer_claims set expires_at = now() - interval '1 minute' where offer_id = pg_temp.o('perpet') and pet_id = pg_temp.pet(1);
set local role authenticated;
select lives_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(1))$$, 'an expired code gives the pet its allowance back');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.o('perpet'), pg_temp.pet(1))$$,
  '23514', 'Per-pet claim limit reached', 'once');
select pg_temp.act(3);
select throws_ok($$select * from public.business_offer_counts('2d090000-0000-4000-8000-000000000001')$$, '42501', 'Not authorized', 'other people cannot read the counts');
select ok(not has_function_privilege('anon', 'public.business_offer_counts(uuid)', 'EXECUTE'), 'nor can visitors');
select pg_temp.act(6);

-- Earlier claims keep their rights -----------------------------------------------------------------
select results_eq($$select tier_applied, status from public.validate_redemption_code((select code from t_codes where k = 'account1'))$$,
  $$values ('certified'::text, 'claimed'::text)$$, 'a claim on version 1 is still valid after the revision');
select results_eq($$select tier_applied, status from public.validate_redemption_code((select code from t_codes where k = 'people1'))$$,
  $$values ('certified'::text, 'claimed'::text)$$, 'an account claim is valid without a pet');

-- Only a pet's own verified adoption certifies it --------------------------------------------------
set local role postgres;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  (pg_temp.pet(6), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '2 years', 'onboarding');
set local role authenticated;
select pg_temp.act(1);
select is((select tier || '/' || reason from public.preview_offer_claim(pg_temp.o('pets')) where pet_id = pg_temp.pet(6)),
  'standard/not_verified', 'linking a pet to an account with a verified pet certifies nothing');

-- Evidence without a claim pet
set local role postgres;
select results_eq($$select e.eligibility_basis, r.pet_id, c.pet_id from public.offer_claim_evidence_snapshots e
    join public.offer_claims c on c.id = e.claim_id join public.pet_adoption_records r on r.id = e.adoption_record_id
    where c.offer_id = pg_temp.o('peoplepet')$$,
  $$values ('adoption_record'::text, pg_temp.pet(1), null::uuid)$$, 'an account claim records which adoption proved it');
create function pg_temp.fake_evidence(p_k text, p_guardian uuid) returns void language plpgsql as $$
declare v_claim uuid := gen_random_uuid(); v_ver uuid; v_token uuid := gen_random_uuid(); v_src public.offer_claim_evidence_snapshots;
begin
  select current_version_id into v_ver from public.offers where id = pg_temp.o(p_k);
  insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
  values (v_token, 'guardian_redemption', extensions.digest(v_token::text, 'sha256'), 'offer_claim', v_claim, now() + interval '1 day', p_guardian);
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, pg_temp.o(p_k), v_ver, p_guardian, null, 'claimed', now() + interval '1 day', v_token, false);
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, eligibility_basis, adoption_record_id)
  select v_claim, pg_temp.o(p_k), v_ver, o.organization_id, o.market_side, 'certified', b.id, 'all', 'adoption_record',
         (select id from public.pet_adoption_records where pet_id = pg_temp.pet(1))
  from public.offers o join public.offer_version_benefits b on b.offer_version_id = v_ver and b.tier = 'certified'
  where o.id = pg_temp.o(p_k);
end $$;
select throws_ok($$select pg_temp.fake_evidence('pets', '10000000-0000-0000-0000-000000000001')$$,
  '23514', 'Certified claim evidence needs the pet''s verified adoption record', 'certified pet-offer evidence always names the claim''s pet');
select throws_ok($$select pg_temp.fake_evidence('people', '10000000-0000-0000-0000-000000000002')$$,
  '23514', 'Certified claim evidence needs the pet''s verified adoption record', 'one account cannot use another account''s adoption record');
select lives_ok($$select pg_temp.fake_evidence('people', '10000000-0000-0000-0000-000000000001')$$, 'the account''s own record is accepted');

select * from finish();
rollback;

-- #607 A1 slice 2: admin offers, hold, transactions and members. Synthetic data; rolled back.
-- Personas (seed): Guardian 10..01, Guardian 10..02, platform admin 10..05, shop owner 10..06.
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
create function pg_temp.state(p_offer text) returns text language sql as $$
  select state from public.platform_offers(p_offer_id => pg_temp.id(p_offer)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into t(k, v) values ('shop', gen_random_uuid()), ('demo', gen_random_uuid()), ('pet', gen_random_uuid());
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'A1 Shop', 'active', false),
  (pg_temp.id('demo'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'A1 Demo', 'active', true);
insert into public.organization_memberships(organization_id, user_id, role, status)
values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values (pg_temp.id('shop'), 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.pets(id, created_by, name, species) values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'A1 Pet', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now() - interval '1 year', 'onboarding');
insert into public.pet_adoption_records(pet_id, shelter_name, first_verification_path, verified_at)
values (pg_temp.id('pet'), 'A1 Rescue', 'administrator_evidence_review', now() - interval '1 day');

-- Offers of the shop ----------------------------------------------------------------
set local role authenticated;
select pg_temp.be('06');
select pg_temp.draft('live', 'Live bath');
select is(pg_temp.publish(pg_temp.id('live-v')), 'published', 'the first offer is live');
select pg_temp.draft('paused', 'Paused bath');
select pg_temp.publish(pg_temp.id('paused-v'));
select * from public.set_structured_offer_status(pg_temp.id('paused'), 'pause');
select pg_temp.draft('later', 'Later bath', jsonb_build_object('starts_at', now() + interval '5 days'));
select pg_temp.publish(pg_temp.id('later-v'));
select pg_temp.draft('draft', 'Draft bath');
select pg_temp.draft('review', 'Big bath', '{"benefits":{"standard":{"kind":"percent_off","percent_bps":4000},"certified":{"kind":"percent_off","percent_bps":8000}}}');
select is(pg_temp.publish(pg_temp.id('review-v')), 'held', 'an unusual reward waits for review');

-- Access ------------------------------------------------------------------------------
create temp table calls(name text, q text);
grant select on calls to authenticated, anon;
insert into calls values
  ('offers', 'select * from public.platform_offers()'),
  ('hold', format('select * from public.platform_hold_offer(%L, %L)', pg_temp.id('live'), 'Because')),
  ('release', format('select * from public.platform_release_offer_hold(%L, %L)', pg_temp.id('live'), 'Because')),
  ('transactions', 'select * from public.platform_transactions()'),
  ('members', 'select * from public.platform_members()'),
  ('member pets', 'select * from public.platform_member_pets(''10000000-0000-0000-0000-000000000001'')');
set local role anon;
select throws_ok(q, '42501', null, 'anon is refused: ' || name) from calls;
set local role authenticated;
select pg_temp.be('02');
select throws_ok(q, '42501', null, 'a Guardian is refused: ' || name) from calls;
select pg_temp.be('06');
select throws_ok(q, '42501', null, 'a business owner is refused: ' || name) from calls;
select pg_temp.be('05');
select throws_ok('select * from private.offer_admin_holds', '42501', null, 'no direct read of holds, even for an admin');

-- Offer list ----------------------------------------------------------------------------
select results_eq(format('select title, state from public.platform_offers(p_organization_id => %L) order by title', pg_temp.id('shop')),
  $$values ('Big bath'::text, 'in_review'::text), ('Draft bath', 'draft'), ('Later bath', 'scheduled'), ('Live bath', 'live'), ('Paused bath', 'paused')$$,
  'each offer has its state');
select results_eq(format('select business_name, organization_status, terms, standard_benefit is not null, hold_reason, review_hold_id, total_count from public.platform_offers(p_offer_id => %L)', pg_temp.id('live')),
  $$values ('A1 Shop'::text, 'active'::text, 'The terms'::text, true, null::text, null::uuid, 1::bigint)$$, 'one offer comes with its terms');
select results_eq(format('select title, total_count from public.platform_offers(p_organization_id => %L, p_state => %L)', pg_temp.id('shop'), 'paused'),
  $$values ('Paused bath'::text, 1::bigint)$$, 'filtered by state');
select is((select count(*)::int from public.platform_offers(p_query => 'a1 SHOP')), 5, 'search matches the business in any case');
select is((select total_count from public.platform_offers(p_organization_id => pg_temp.id('shop'), p_limit => 1, p_offset => 1)), 5::bigint, 'paged with a total');
select throws_ok('select * from public.platform_offers(p_state => ''x'')', '22023', null, 'an unknown state is refused');
select is((select count(*)::int from public.platform_held_offers() where hold_id = (select review_hold_id from public.platform_offers(p_offer_id => pg_temp.id('review')))),
  1, 'review_hold_id is the id the review decision takes');
select lives_ok(format('select * from public.platform_review_held_offer(%L, %L, %L)',
  (select review_hold_id from public.platform_offers(p_offer_id => pg_temp.id('review'))), 'reject', 'Too large'), 'a held draft is sent back');
select results_eq(format('select state, review_hold_id from public.platform_offers(p_offer_id => %L)', pg_temp.id('review')),
  $$values ('sent_back'::text, null::uuid)$$, 'and reads as sent back');

-- Hold ------------------------------------------------------------------------------------
select pg_temp.be('01');
select pg_temp.claim('c1', 'live');
select pg_temp.be('05');
select throws_ok(format('select * from public.platform_hold_offer(%L, %L)', pg_temp.id('live'), ' '), '22023', null, 'a hold needs a reason');
select throws_ok(format('select * from public.platform_hold_offer(%L, %L)', gen_random_uuid(), 'Because'), 'P0002', null, 'an unknown offer is refused');
select throws_ok(format('select * from public.platform_hold_offer(%L, %L)', pg_temp.id('draft'), 'Because'), '23514', null, 'a draft cannot be held');
select throws_ok(format('select * from public.platform_release_offer_hold(%L, %L)', pg_temp.id('live'), 'Because'), '23514', null, 'nothing to release yet');
select results_eq(format('select offer_status, on_hold from public.platform_hold_offer(%L, %L)', pg_temp.id('live'), 'Price looks wrong.'),
  $$values ('suspended'::text, true)$$, 'an admin holds a live offer');
select throws_ok(format('select * from public.platform_hold_offer(%L, %L)', pg_temp.id('live'), 'Again'), '23514', 'This offer is already on hold', 'once');
select results_eq(format('select state, hold_reason, held_by_name from public.platform_offers(p_offer_id => %L)', pg_temp.id('live')),
  $$values ('on_hold'::text, 'Price looks wrong.'::text, 'Platform Admin'::text)$$, 'the list shows the hold, why and by whom');
select is((select count(*)::int from public.public_structured_offers(pg_temp.id('shop'))), 0, 'a held offer leaves the marketplace');
select pg_temp.be('01');
select throws_ok(format('select * from public.claim_structured_offer(%L, %L)', pg_temp.id('live'), pg_temp.id('pet')), null, null, 'and takes no new claims');
select pg_temp.be('06');
select throws_ok(format('select * from public.set_structured_offer_status(%L, %L)', pg_temp.id('live'), 'resume'), '23514',
  'Shelter Pawtners put this offer on hold: Price looks wrong. Contact support to have it checked.', 'the business cannot resume it and is told why');
insert into t(k, v) select 'live-v2', offer_version_id from public.start_structured_offer_revision(pg_temp.id('live'));
select throws_ok(format('select pg_temp.publish(%L)', pg_temp.id('live-v2')), '23514', null, 'or publish a new version over it');
select lives_ok($$insert into t(k, v) select 'r1', pg_temp.redeem('c1')$$, 'a code given out before the hold still works');

-- A flagged change of a held offer cannot be approved around the hold.
select lives_ok(format('select * from public.save_structured_offer_draft(%L, (select draft_revision from public.offer_versions where id = %L), %L)', pg_temp.id('live-v2'), pg_temp.id('live-v2'),
  '{"benefits":{"standard":{"kind":"percent_off","percent_bps":4000},"certified":{"kind":"percent_off","percent_bps":8000}}}'), 'the business edits the draft');
select is(pg_temp.publish(pg_temp.id('live-v2')), 'held', 'a flagged change goes to review');
select pg_temp.be('05');
select throws_ok(format('select * from public.platform_review_held_offer(%L, %L, %L)',
  (select review_hold_id from public.platform_offers(p_offer_id => pg_temp.id('live'))), 'approve', 'Fine now'), '23514',
  'This offer is on hold. Release the hold before you approve the change.', 'approval waits for the release');

select results_eq(format('select offer_status, on_hold from public.platform_release_offer_hold(%L, %L)', pg_temp.id('live'), 'Checked'),
  $$values ('active'::text, false)$$, 'release puts it back live');
select is(pg_temp.state('live'), 'live', 'and the list agrees');
select is((select count(*)::int from public.public_structured_offers(pg_temp.id('shop'))), 1, 'and it is back in the marketplace');

select * from public.platform_hold_offer(pg_temp.id('paused'), 'Look into it');
select is(pg_temp.state('paused'), 'on_hold', 'a paused offer can be held too');
select results_eq(format('select offer_status from public.platform_release_offer_hold(%L, %L)', pg_temp.id('paused'), 'Checked'),
  $$values ('suspended'::text)$$, 'and stays paused by the business after the release');
select pg_temp.be('06');
select lives_ok(format('select * from public.set_structured_offer_status(%L, %L)', pg_temp.id('paused'), 'resume'), 'which can then resume it');
select pg_temp.be('05');
select * from public.platform_hold_offer(pg_temp.id('later'), 'Look into it');
select * from public.platform_release_offer_hold(pg_temp.id('later'), 'Checked');
select is(pg_temp.state('later'), 'scheduled', 'a scheduled offer returns to scheduled');
select * from public.platform_hold_offer(pg_temp.id('later'), 'Look into it');
select pg_temp.be('06');
select lives_ok(format('select * from public.set_structured_offer_status(%L, %L)', pg_temp.id('later'), 'end'), 'the business may end a held offer');
select pg_temp.be('05');
select * from public.platform_release_offer_hold(pg_temp.id('later'), 'Checked');
select is(pg_temp.state('later'), 'ended', 'and a release does not revive it');
reset role;
select is((select count(*)::int from private.audit_events where target_id = pg_temp.id('live') and action in ('offer.admin_hold', 'offer.admin_hold_release')
  and actor_id = '10000000-0000-0000-0000-000000000005' and context ->> 'reason' is not null), 2, 'hold and release are audited with the reason');

-- Transactions ------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.be('01');
select pg_temp.claim('c2', 'paused');
select pg_temp.be('05');
select results_eq(format('select state, member_name, pet_name, business_name, tier_applied, redeemed_by_name, can_reverse from public.platform_transactions(p_offer_id => %L)', pg_temp.id('live')),
  $$values ('redeemed'::text, 'Guardian A'::text, 'A1 Pet'::text, 'A1 Shop'::text, 'certified'::text, 'Partner B'::text, true)$$, 'a used claim shows who, what and where');
select results_eq(format('select claim_id, redemption_id, can_reverse, total_count from public.platform_transactions(p_organization_id => %L, p_state => %L)', pg_temp.id('shop'), 'claimed'),
  format('values (%L::uuid, null::uuid, false, 1::bigint)', pg_temp.id('c2')), 'an open claim has no redemption');
select is((select count(*)::int from public.platform_transactions(p_member_id => '10000000-0000-0000-0000-000000000001', p_organization_id => pg_temp.id('shop'))), 2, 'filtered by member');
select is((select count(*)::int from public.platform_transactions(p_member_id => '10000000-0000-0000-0000-000000000002', p_organization_id => pg_temp.id('shop'))), 0, 'another member has none');
select is((select count(*)::int from public.platform_transactions(p_organization_id => pg_temp.id('shop'),
  p_from => (now() at time zone 'America/Detroit')::date, p_to => (now() at time zone 'America/Detroit')::date)), 2, 'both days are included');
select is((select count(*)::int from public.platform_transactions(p_organization_id => pg_temp.id('shop'), p_to => (now() at time zone 'America/Detroit')::date - 1)), 0, 'an earlier end leaves today out');
select is((select total_count from public.platform_transactions(p_organization_id => pg_temp.id('shop'), p_limit => 1, p_offset => 1)), 2::bigint, 'paged with a total');
select throws_ok('select * from public.platform_transactions(p_state => ''x'')', '22023', null, 'an unknown state is refused');
select is((select count(*)::int from public.platform_transactions(p_organization_id => pg_temp.id('shop')) x
  where strpos(replace(x::text, '-', ''), replace((select code from t where k = 'c1'), '-', '')) > 0
     or strpos(replace(x::text, '-', ''), replace((select code from t where k = 'c2'), '-', '')) > 0), 0, 'no code is returned');
select public.reverse_redemption(pg_temp.id('r1'), 'Wrong item');
select results_eq(format('select state, reversal_reason, reversed_at is not null, can_reverse from public.platform_transactions(p_offer_id => %L)', pg_temp.id('live')),
  $$values ('reversed'::text, 'Wrong item'::text, true, false)$$, 'a reversal shows its reason');

-- Members --------------------------------------------------------------------------------------
select results_eq($$select full_name, email, email_confirmed, is_admin, claimed_count, redeemed_count, total_count from public.platform_members(p_query => 'GUARDIAN-a@')$$,
  $$values ('Guardian A'::text, 'guardian-a@example.invalid'::text, true, false, 2, 0, 1::bigint)$$, 'search finds a member by email');
select is((select sheltercard_count from public.platform_members(p_member_id => '10000000-0000-0000-0000-000000000001')), 1, 'with the ShelterCARDs that stand');
select is((select organization_names from public.platform_members(p_member_id => '10000000-0000-0000-0000-000000000006')), array['A1 Shop'], 'and real organizations only');
select is((select is_admin from public.platform_members(p_member_id => '10000000-0000-0000-0000-000000000005')), true, 'an administrator is marked');
select ok((select count(*) = 1 and min(total_count) >= 7 from public.platform_members(p_limit => 1)), 'paged with a total');
select results_eq($$select pet_name, shelter_name, certificate_code is not null from public.platform_member_pets('10000000-0000-0000-0000-000000000001')$$,
  $$values ('A1 Pet'::text, 'A1 Rescue'::text, true)$$, 'a member''s pets come with their card, without demo pets');
reset role;
update public.pawsport_certificates set status = 'revoked', revoked_at = now(), revoke_reason = 'QA' where pet_id = pg_temp.id('pet');
set local role authenticated;
select is((select certificate_code from public.platform_member_pets('10000000-0000-0000-0000-000000000001')), null, 'a revoked card is not shown');
select throws_ok(format('select * from public.platform_member_pets(%L)', gen_random_uuid()), 'P0002', null, 'an unknown member is refused');

select * from finish();
rollback;

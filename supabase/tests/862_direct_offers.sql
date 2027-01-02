-- #862 packet 4: direct offers. Synthetic data; rolled back.
-- Personas (seed): Guardians 10..01 and 10..02, shelter owner 10..04, platform admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid, x text);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.offer(p_k text, p_title text, p_benefits jsonb) returns void language plpgsql as $$
declare v_offer uuid; v_version uuid; r integer;
begin
  select offer_id, offer_version_id, draft_revision into v_offer, v_version, r from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', p_title, 'summary', 'S', 'terms', 'The terms', 'redemption_instructions', 'R', 'open_ended', true,
      'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'greater_value', 'benefits', p_benefits));
  insert into t(k, v) values (p_k, v_offer);
  if p_k <> 'draft' then
    perform public.acknowledge_structured_offer_terms(v_version, r);
    perform public.publish_structured_offer(v_version, (select draft_revision from public.offer_versions where id = v_version));
  end if;
end $$;
create function pg_temp.send(p_k text, p_offer text, p_target jsonb) returns text language plpgsql as $$
declare r record;
begin
  select * into r from public.send_direct_offer(pg_temp.id('shop'), pg_temp.id(p_offer), p_target, gen_random_uuid());
  insert into t(k, v) values (p_k, r.send_id);
  return concat_ws(',', coalesce(r.reached::text, '-'), r.fewer_than_five);
end $$;
create function pg_temp.pet(p_k text) returns jsonb language sql security definer as $$
  select jsonb_build_object('listing_id', listing_id) from private.pet_directory_settings where pet_id = pg_temp.id(p_k) $$;
create function pg_temp.got(p_k text) returns integer language sql security definer as $$
  select count(*)::integer from private.direct_offer_deliveries where pet_id = pg_temp.id(p_k) $$;
create function pg_temp.age(p_by interval) returns void language sql security definer as $$
  update private.direct_offer_deliveries set delivered_at = delivered_at - p_by;
  update private.direct_offer_sends set sent_at = sent_at - p_by $$;
create function pg_temp.mine(p_pet text) returns text language sql as $$
  select string_agg(title, ',' order by title) from public.my_direct_offers(pg_temp.id(p_pet)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Access.
select is((select count(*)::integer from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ 'direct_offer'
             and has_function_privilege('anon', p.oid, 'execute')), 0, 'a visitor can call nothing here');
select is((select count(*)::integer from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname ~ '^(do|pd_known)_?'
             and p.proname in ('do_pet_linked', 'do_refusal', 'do_sendable_offer', 'do_reach', 'do_target', 'do_visible', 'do_my_delivery', 'pd_known')
             and has_function_privilege('authenticated', p.oid, 'execute')), 0, 'the helpers are not callable');
select is((select count(*)::integer from pg_class c where c.relnamespace = 'private'::regnamespace and c.relname like 'direct\_offer\_%' and c.relkind = 'r'
             and (has_table_privilege('authenticated', c.oid, 'select') or not c.relrowsecurity)), 0, 'no client reads the tables');

-- A shop, a shelter, and pets in a city of their own.
insert into t(k, v) select k, gen_random_uuid() from unnest(array['shop', 'org', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'cat', 'off']) k;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'DO Shop', 'active', now(), false),
  (pg_temp.id('org'), '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'DO Shelter', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  (pg_temp.id('org'), '10000000-0000-0000-0000-000000000004', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values (pg_temp.id('shop'), 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.pets(id, created_by, name, species)
select v, '10000000-0000-0000-0000-000000000001', 'Do' || k, case when k = 'cat' then 'cat' else 'dog' end
from t where k not in ('shop', 'org');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
select v, ('10000000-0000-0000-0000-0000000000' || case when k = 'd6' then '02' else '01' end)::uuid, 'primary', 'active', now() - interval '1 year', 'onboarding'
from t where k not in ('shop', 'org');
insert into public.pet_profile_details(pet_id, city) select v, 'Dotown' from t where k not in ('shop', 'org')
on conflict (pet_id) do update set city = excluded.city;

set local role authenticated;
select pg_temp.be('06');
select pg_temp.offer('bath', 'Bath', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}');
select pg_temp.offer('trim', 'Trim', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}');
select pg_temp.offer('draft', 'Draft', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}');

-- Off, then the conditions for a business.
select results_eq($$select can_send, reason from public.business_direct_offers_status(pg_temp.id('shop'))$$, $$values (false, 'closed')$$, 'closed at first');
select throws_ok($$select pg_temp.send('x', 'bath', '{}')$$, '23514', null, 'nothing is sent while closed');
select pg_temp.be('05');
select throws_ok($$select public.platform_set_direct_offers_open(true, 'try to open')$$, '23514', null, 'an administrator cannot make the first opening');
reset role;
insert into private.direct_offer_switch(is_open, reason) values (true, 'test opening');
insert into private.pet_directory_switch(is_open, reason) values (true, 'test opening');
select throws_ok($$delete from private.direct_offer_switch$$, null, null, 'the switch history is not edited');
set local role authenticated;
select pg_temp.be('06');
select is((select reason from public.business_direct_offers_status(pg_temp.id('shop'))), 'terms_required', 'terms come first');
reset role;
insert into private.organization_terms_acceptances(organization_id, terms_version, accepted_by)
values (pg_temp.id('shop'), 'local-test', '10000000-0000-0000-0000-000000000006');
set local role authenticated;
select is((select can_send from public.business_direct_offers_status(pg_temp.id('shop'))), true, 'ready');
select throws_ok($$select pg_temp.send('x', 'draft', '{}')$$, '23514', null, 'a draft is not sent');
select throws_ok($$select pg_temp.send('x', 'bath', '{"message":"hi"}')$$, '22023', null, 'no free text');
select throws_ok($$select pg_temp.send('x', 'bath', '{"city":"48067"}')$$, '22023', null, 'no ZIP');
select throws_ok($$select pg_temp.send('x', 'bath', '{"listing_id":"nope"}')$$, 'P0002', null, 'only a listed pet');
select pg_temp.be('01');
select throws_ok($$select pg_temp.send('x', 'bath', '{}')$$, '42501', null, 'only the business sends');
select throws_ok($$select * from public.business_direct_offer_sends(pg_temp.id('shop'))$$, '42501', null, 'or sees results');

-- One pet that takes no offers looks the same as one that does.
select lives_ok($$select public.save_pet_directory_settings(pg_temp.id('off'), '{"direct_offers":false}')$$, 'a Guardian turns offers off');
select lives_ok($$select public.save_pet_directory_settings(pg_temp.id('d5'), '{"show_in_directory":false}')$$, 'and hides another pet');
select pg_temp.be('06');
select is((select reached from public.direct_offer_reach(pg_temp.id('shop'), pg_temp.id('bath'), '{"pet_type":"dog","city":"dotown"}')), 6, 'six dogs, the hidden one included');
select is(pg_temp.send('s-off', 'bath', pg_temp.pet('off')), '-,t', 'the pet with offers off');
select is(pg_temp.send('s-d1', 'bath', pg_temp.pet('d1')), '-,t', 'and one that takes them: the same answer');
select results_eq($$select pg_temp.got('off'), pg_temp.got('d1')$$, $$values (0, 1)$$, 'only one got it');
select throws_ok($$select pg_temp.send('x', 'trim', pg_temp.pet('off'))$$, '23514', null, 'a second send is refused alike');
select throws_ok($$select pg_temp.send('x', 'trim', pg_temp.pet('d1'))$$, '23514', null, 'for both');
select throws_ok($$select pg_temp.send('x', 'bath', pg_temp.pet('d5'))$$, 'P0002', null, 'a hidden pet cannot be picked');
select results_eq($$select reached, fewer_than_five from public.direct_offer_reach(pg_temp.id('shop'), pg_temp.id('bath'), '{"pet_type":"dog","city":"Dotown"}')$$,
  $$values (6, false)$$, 'the total does not show whether the single pet took it');
select results_eq($$select reached, fewer_than_five from public.direct_offer_reach(pg_temp.id('shop'), pg_temp.id('bath'), '{"pet_type":"cat","city":"Dotown"}')$$,
  $$values (null::integer, true)$$, 'a small group shows no number');

-- A group, the 15 days, and a repeated click.
insert into t(k, v) values ('req', gen_random_uuid());
insert into t(k, v) select 's-dogs', send_id from public.send_direct_offer(pg_temp.id('shop'), pg_temp.id('trim'), '{"pet_type":"dog","city":"Dotown"}', pg_temp.id('req'));
select is((select send_id from public.send_direct_offer(pg_temp.id('shop'), pg_temp.id('trim'), '{"pet_type":"dog","city":"Dotown"}', pg_temp.id('req'))),
  pg_temp.id('s-dogs'), 'a repeated click returns the first send');
select results_eq($$select pg_temp.got('d1'), pg_temp.got('d2'), pg_temp.got('d5'), pg_temp.got('cat')$$, $$values (1, 1, 1, 0)$$, 'one in 15 days for each pet');
select is((select reached from public.direct_offer_reach(pg_temp.id('shop'), pg_temp.id('bath'), '{"pet_type":"dog","city":"Dotown"}')), null, 'nobody new for now');

-- The Guardian.
select pg_temp.be('01');
select results_eq($$select pg_temp.mine('d1'), pg_temp.mine('d2'), pg_temp.mine('off'), pg_temp.mine('d6')$$, $$values ('Bath', 'Trim', null::text, null::text)$$, 'offers on their own pets');
select results_eq($$select business_name, tier, claimable, open_claim_id from public.my_direct_offers(pg_temp.id('d1'))$$, $$values ('DO Shop', 'standard', true, null::uuid)$$, 'ready to claim');
select is((select count(*)::integer from public.my_direct_offer_notice()), 5, 'one notice with a row for each pet');
select lives_ok($$select public.mark_direct_offer_notice_seen()$$, 'closed');
select is((select count(*)::integer from public.my_direct_offer_notice()), 0, 'and gone');
select pg_temp.be('06');
select pg_temp.send('s-cat', 'bath', pg_temp.pet('cat'));
select pg_temp.be('01');
select is(pg_temp.mine('cat'), 'Bath', 'a later offer is on the card');
select is((select count(*)::integer from public.my_direct_offer_notice()), 0, 'without a second notice that day');
reset role;
update private.direct_offer_notice_seen set seen_at = seen_at - interval '1 day' where guardian_id = '10000000-0000-0000-0000-000000000001';
update private.direct_offer_deliveries set delivered_at = delivered_at - interval '2 days' where pet_id <> pg_temp.id('cat');
set local role authenticated;
select results_eq($$select pet_name, offer_count, business_names from public.my_direct_offer_notice()$$, $$values ('Docat', 1, array['DO Shop'])$$, 'it comes the next day');

-- Open, claim, use, and what the business sees.
insert into t(k, v) select 'del-' || pet_name, delivery_id from public.my_direct_offers();
select lives_ok($$select public.open_direct_offer(pg_temp.id('del-Dod2'))$$, 'opened');
select lives_ok($$select public.open_direct_offer(pg_temp.id('del-Dod2'))$$, 'twice');
insert into t(k, v, x) select 'claim', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('trim'), pg_temp.id('d2'));
select is((select open_claim_id from public.my_direct_offers(pg_temp.id('d2'))), pg_temp.id('claim'), 'claimed the usual way');
select pg_temp.be('02');
select throws_ok($$select public.open_direct_offer(pg_temp.id('del-Dod2'))$$, 'P0002', null, 'nobody else opens it');
select throws_ok($$select public.report_direct_offer(pg_temp.id('del-Dod2'), 'other')$$, 'P0002', null, 'or reports it');
select pg_temp.be('06');
select results_eq($$select reached, opened, claimed, used from public.business_direct_offer_sends(pg_temp.id('shop')) where send_id = pg_temp.id('s-dogs')$$,
  $$values (6, 1, 1, 0)$$, 'claimed');
select * from public.validate_redemption_code((select x from t where k = 'claim'));
select lives_ok($$select public.confirm_redemption((select x from t where k = 'claim'))$$, 'the business confirms the visit');
select results_eq($$select reached, opened, claimed, used from public.business_direct_offer_sends(pg_temp.id('shop')) where send_id = pg_temp.id('s-dogs')$$,
  $$values (6, 1, 1, 1)$$, 'and used');
select results_eq($$select target_name, one_pet, reached, fewer_than_five, opened from public.business_direct_offer_sends(pg_temp.id('shop'))
                    where send_id in (pg_temp.id('s-off'), pg_temp.id('s-d1')) order by target_name$$,
  $$values ('Dooff', true, null::integer, true, null::integer), (null, true, null, true, null)$$, 'a single pet shows no delivery or opening');

-- Stop a business, for every pet of that Guardian.
select pg_temp.be('02');
select throws_ok($$select public.set_direct_offers_from(gen_random_uuid(), false)$$, 'P0002', null, 'only a business that sent something');
select pg_temp.be('01');
select is(public.set_direct_offers_from(pg_temp.id('shop'), false), false, 'stopped');
select is((select count(*)::integer from public.my_direct_offers()), 0, 'its offers leave the cards');
select is((select string_agg(business_name, ',') from public.my_stopped_direct_offer_businesses()), 'DO Shop', 'listed among the stopped');
select pg_temp.age('16 days');
select pg_temp.be('06');
select is(pg_temp.send('s-after', 'bath', '{"pet_type":"dog","city":"Dotown"}'), '-,t', 'a later send');
select results_eq($$select pg_temp.got('d2'), pg_temp.got('d6')$$, $$values (1, 2)$$, 'reaches only the other Guardian');
select pg_temp.be('01');
select is(public.set_direct_offers_from(pg_temp.id('shop'), true), true, 'allowed again');
select is(pg_temp.mine('d1'), 'Bath', 'and the open ones are back');

-- Report.
insert into t(k, x) select 'ref', public.report_direct_offer(pg_temp.id('del-Dod1'), 'misleading', 'Not what it says');
select is(public.report_direct_offer(pg_temp.id('del-Dod1'), 'other'), (select x from t where k = 'ref'), 'one case for each offer');
reset role;
select results_eq($$select category, status, related_organization_id = pg_temp.id('shop'), related_offer_id = pg_temp.id('bath'), related_pet_id = pg_temp.id('d1')
                    from public.support_tickets where reference_code = (select x from t where k = 'ref')$$,
  $$values ('marketplace_offer', 'new', true, true, true)$$, 'in the support queue');
set local role authenticated;
select throws_ok($$select public.report_direct_offer(pg_temp.id('del-Dod1'), 'spam')$$, '22023', null, 'with a reason from the list');

-- A new home does not get the last home's offers; a new co-Guardian does.
reset role;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at)
values (pg_temp.id('d1'), '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', clock_timestamp());
set local role authenticated;
select pg_temp.be('02');
select is(pg_temp.mine('d1'), 'Bath', 'a co-Guardian sees them');
reset role;
update public.guardianships set status = 'ended', ended_at = clock_timestamp(), end_reason = 'transferred' where pet_id in (pg_temp.id('d1'), pg_temp.id('d2')) and ended_at is null;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at)
select pg_temp.id(k), '10000000-0000-0000-0000-000000000002', 'primary', 'active', clock_timestamp() from unnest(array['d1', 'd2']) k;
set local role authenticated;
select is(pg_temp.mine('d2'), null, 'a new home starts empty');
select pg_temp.be('01');
select is(pg_temp.mine('d2'), null, 'and the last home no longer sees them');

-- An adopter without an account: the offer waits.
select pg_temp.be('04');
with r as (select * from public.add_shelter_pet(pg_temp.id('org'), '{"pet_name":"Dojuno","species":"rabbit"}'))
insert into t(k, v) select 'sp', shelter_pet_id from r union all select 'juno', pet_id from r;
set constraints all immediate;
select public.certify_shelter_pet(pg_temp.id('sp'), 'shelter-pet-v1');
select public.set_shelter_pet_adoptable(pg_temp.id('sp'), true);
select pg_temp.be('06');
select throws_ok($$select pg_temp.send('x', 'bath', pg_temp.pet('juno'))$$, 'P0002', null, 'a pet waiting for a home gets none');
select pg_temp.be('04');
insert into t(k, v) select 'act', activation_id from public.name_shelter_pet_guardian(pg_temp.id('sp'), jsonb_build_object(
  'adopter_name', 'Pat Adopter', 'adopter_email', 'adopter-do@example.invalid',
  'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
select pg_temp.be('06');
select pg_temp.send('s-juno', 'bath', pg_temp.pet('juno'));
select is(pg_temp.got('juno'), 1, 'it waits on the pet');
reset role;
savepoint joined;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at)
values (pg_temp.id('juno'), '10000000-0000-0000-0000-000000000002', 'primary', 'active', clock_timestamp());
set local role authenticated;
select pg_temp.be('02');
select is(pg_temp.mine('juno'), 'Bath', 'and is there when the Guardian joins');
select ok(exists (select 1 from public.my_direct_offer_notice() where pet_name = 'Dojuno'), 'with a notice');
reset role;
rollback to savepoint joined;
update private.shelter_pets set pet_id = pg_temp.id('d6') where id = pg_temp.id('sp');
select results_eq($$select pg_temp.got('juno'), pg_temp.got('d6')$$, $$values (0, 3)$$, 'it follows to a pet the Guardian already had');

-- Administrators.
set local role authenticated;
select pg_temp.be('01');
select throws_ok($$select public.platform_set_direct_offer_business(pg_temp.id('shop'), true, 'not mine')$$, '42501', null, 'a member cannot stop a business');
select throws_ok($$select * from public.platform_direct_offer_businesses()$$, '42501', null, 'or see the list');
select pg_temp.be('05');
select is(public.platform_set_direct_offer_business(pg_temp.id('shop'), true, 'Reported'), true, 'an administrator stops it');
select results_eq($$select reports, stopped, stop_reason from public.platform_direct_offer_businesses() where organization_id = pg_temp.id('shop')$$,
  $$values (1::bigint, true, 'Reported')$$, 'with its reports');
select pg_temp.be('06');
select throws_ok($$select pg_temp.send('x', 'bath', '{}')$$, '23514', null, 'it cannot send');
select pg_temp.be('02');
select is(pg_temp.mine('d6'), null, 'and its offers are gone');
select pg_temp.be('05');
select is(public.platform_set_direct_offer_business(pg_temp.id('shop'), false, 'Resolved'), false, 'allowed again');
select pg_temp.be('02');
select isnt(pg_temp.mine('d6'), null, 'they return');
select pg_temp.be('05');
select is(public.platform_set_direct_offers_open(false, 'Pause for a check'), false, 'the whole feature closes');
select pg_temp.be('02');
select is(pg_temp.mine('d6'), null, 'for everyone');

select * from finish();
rollback;

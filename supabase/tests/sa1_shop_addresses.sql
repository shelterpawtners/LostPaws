-- SA-1: a shop's street address is confirmed by the shop, needed for in-store
-- offers, and shown only while the business is public. Synthetic, rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

create temp table t(k text primary key, v uuid, n integer);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.save(p_street text, p_state text default 'mi', p_zip text default '48067', p_location uuid default null)
returns uuid language sql as $$
  select location_id from public.save_business_address(pg_temp.id('shop'), p_street, 'Royal Oak', p_state, p_zip, null, p_location) $$;
create function pg_temp.draft(p_k text, p_where text) returns void language plpgsql as $$
declare v uuid; o uuid; r integer;
begin
  select offer_id, offer_version_id, draft_revision into o, v, r from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', 'Bath day', 'summary', 'Save on a bath', 'terms', 'One per visit', 'open_ended', true,
      'redemption_instructions', 'Show the code', 'applicability', p_where, 'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'),
      'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                     'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))));
  select a.draft_revision into r from public.acknowledge_structured_offer_terms(v, r) a;
  insert into t(k, v, n) values (p_k, v, r), (p_k || '-offer', o, 0);
end $$;
create function pg_temp.publish(p_k text) returns text language sql as
  $$ select p.version_status from t, public.publish_structured_offer(t.v, t.n) p where t.k = p_k $$;
create function pg_temp.shown(p_k text) returns integer language sql as
  $$ select count(*)::int from public.offer_shop_addresses(array[pg_temp.id(p_k || '-offer')]) $$;

set local role authenticated;
select pg_temp.be('01');
do $$
declare d uuid;
begin
  insert into public.organization_onboarding_drafts(created_by, partner_kind, form_data)
  values (auth.uid(), 'petbiz', '{}') returning id into d;
  insert into t(k, v) values ('shop', public.create_partner_organization('petbiz', jsonb_build_object('name', 'SA1 Shop',
    'email', 'sa1@example.invalid', 'street', '9 Home Road', 'city', 'Royal Oak', 'state', 'MI', 'postal', '48067'), d));
end $$;
select lives_ok(format($$select * from public.save_partner_profile(%L, '{"public_description":"SA1","business_model":"physical"}', null, 'publish')$$,
  pg_temp.id('shop')), 'the shop publishes its profile');
select is((select organization_status from public.accept_business_terms(pg_temp.id('shop'), 'local-test', true)), 'active', 'and goes live');
select lives_ok(format('select * from public.set_organization_market_side(%L, %L, %L)', pg_temp.id('shop'), 'pets', 'activate'), 'on the Pets side');

-- A sign-up address is not shown and does not count until it is confirmed -----
select is(public.public_partner_profile_details(pg_temp.id('shop'))->'locations'->0->>'street', null, 'a sign-up address is not shown');
select is(public.public_partner_profile_details(pg_temp.id('shop'))->'locations'->0->>'city', 'Royal Oak', 'its city still is');
select pg_temp.draft('store', 'all_organization_locations');
select pg_temp.draft('nation', 'national');
select pg_temp.draft('web', 'online');
select throws_ok($$select pg_temp.publish('store')$$, '23514', 'Add the shop address before publishing an in-store offer', 'an in-store offer needs the address');
select throws_ok($$select pg_temp.publish('nation')$$, '23514', null, 'so does a nationwide one');
select is(pg_temp.publish('web'), 'published', 'an online offer does not');
select is(pg_temp.shown('web'), 0, 'an unconfirmed address is not returned for a live offer');

-- Saving ----------------------------------------------------------------------
select throws_ok($$select pg_temp.save('  ')$$, '22023', 'Enter the street address', 'the street is required');
select throws_ok($$select pg_temp.save('1 Main St', 'Michigan')$$, '22023', null, 'the state is two letters');
select throws_ok($$select pg_temp.save('1 Main St', 'MI', '4806')$$, '22023', null, 'the ZIP has five digits');
select throws_ok($$select pg_temp.save('1 Main St', 'MI', '48067', gen_random_uuid())$$, 'P0002', null, 'an unknown location is refused');
select pg_temp.be('02');
select throws_ok($$select pg_temp.save('1 Main St')$$, '42501', null, 'another account cannot save it');
reset role;
update public.organization_locations set latitude = 42.489, longitude = -83.144 where organization_id = pg_temp.id('shop');
insert into public.organization_memberships(organization_id, user_id, role, status)
  values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000002', 'administrator', 'active');
set local role authenticated;
select lives_ok($$insert into t(k, v) values ('place', pg_temp.save(' 9 Home Road '))$$, 'an administrator who did not create it can confirm it');
reset role;
select results_eq(format($$select street_address_1, state_province, latitude is not null, count(*) over ()::int from public.organization_locations where organization_id = %L$$, pg_temp.id('shop')),
  $$values ('9 Home Road', 'MI', true, 1)$$, 'the same row is confirmed and keeps its coordinates');
set local role authenticated;
select lives_ok($$select pg_temp.save('215 S Main St', 'mi', '48067-1234', pg_temp.id('place'))$$, 'the address can be edited');
reset role;
select results_eq(format($$select street_address_1, state_province, postal_code, latitude is null and longitude is null from public.organization_locations where organization_id = %L$$, pg_temp.id('shop')),
  $$values ('215 S Main St', 'MI', '48067-1234', true)$$, 'and old coordinates are dropped');
select is((select count(*)::int from private.audit_events where action = 'organization.address_save' and target_id = pg_temp.id('shop')), 2, 'each save is audited');

-- Publishing and public reads ---------------------------------------------------
set local role authenticated;
select is(pg_temp.publish('store'), 'published', 'the in-store offer goes live');
select pg_temp.draft('later', 'all_organization_locations');
set local role anon;
select results_eq($$select street_address_1, city, state, postal_code from public.offer_shop_addresses(array[pg_temp.id('store-offer')])$$,
  $$values ('215 S Main St', 'Royal Oak', 'MI', '48067-1234')$$, 'anyone sees the address of a live offer');
select is(pg_temp.shown('web'), 0, 'an online-only offer shows no address');
select is(pg_temp.shown('later'), 0, 'an offer that was never live returns nothing');
select is(public.public_partner_profile_details(pg_temp.id('shop'))->'locations'->0->>'street', '215 S Main St', 'the public profile shows it');
select throws_ok($$select * from public.save_business_address(pg_temp.id('shop'), '1', 'a', 'MI', '48067')$$, '42501', null, 'a visitor cannot save');
select throws_ok($$select * from public.offer_shop_addresses(array(select gen_random_uuid() from generate_series(1, 201)))$$, '22023', null, 'a read has a limit');
set local role authenticated;
select pg_temp.be('03');
select is((select count(*)::int from public.organization_locations where organization_id = pg_temp.id('shop')), 0, 'other accounts do not read the table row');
select pg_temp.be('01');
select is((select count(*)::int from public.organization_locations where organization_id = pg_temp.id('shop')), 1, 'the shop does');

-- Offers that are already live stay live ------------------------------------------
reset role;
update public.organization_locations set address_confirmed_at = null where organization_id = pg_temp.id('shop');
set local role authenticated;
select is((select count(*)::int from public.public_structured_offers(pg_temp.id('shop'))), 2, 'live offers stay live without an address');
select throws_ok($$select pg_temp.publish('later')$$, '23514', null, 'a new one waits');
select lives_ok($$select pg_temp.save('215 S Main St')$$, 'the address is confirmed again');

-- Hidden businesses -----------------------------------------------------------------
reset role;
update public.organization_partner_profiles set publication_status = 'suspended' where organization_id = pg_temp.id('shop');
select is(pg_temp.shown('store'), 0, 'nothing while the profile is suspended');
update public.organization_partner_profiles set publication_status = 'published' where organization_id = pg_temp.id('shop');
update public.organizations set status = 'suspended' where id = pg_temp.id('shop');
select is(pg_temp.shown('store'), 0, 'nothing while the business is suspended');
select is(public.public_partner_profile_details(pg_temp.id('shop')), null, 'and no public profile');
update public.organizations set status = 'draft' where id = pg_temp.id('shop');
select is(pg_temp.shown('store'), 0, 'nothing while it is waiting');
update public.organizations set status = 'active' where id = pg_temp.id('shop');
select is(pg_temp.shown('store'), 1, 'and it returns with the business');

select is(has_function_privilege('anon', 'public.save_business_address(uuid,text,text,text,text,text,uuid)', 'execute'), false, 'saving is for signed-in accounts');
select is(has_function_privilege('authenticated', 'private.sa1_is_shop_address(public.organization_locations)', 'execute'), false, 'the helper is private');
select * from finish();
rollback;

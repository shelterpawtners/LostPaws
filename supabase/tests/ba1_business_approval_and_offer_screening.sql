-- BA-1: business approval by accepted terms, offer screening and platform
-- controls. Synthetic data only; rolled back.
-- Personas (seed): Guardian 10..01 and 10..02, business 10..03, shelter 10..04,
-- platform admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select plan(69);

create temp table t(k text primary key, v uuid, n integer, s text);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.new_shop(p_name text) returns uuid language plpgsql as $$
declare d uuid;
begin
  insert into public.organization_onboarding_drafts(created_by, partner_kind, form_data)
  values (auth.uid(), 'petbiz', '{}') returning id into d;
  return public.create_partner_organization('petbiz', jsonb_build_object('name', p_name, 'email', 'ba1@example.invalid', 'city', 'Royal Oak', 'state', 'MI'), d);
end $$;
create function pg_temp.draft(p_k text, p_org uuid, p_draft jsonb) returns void language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer(p_org, 'pets',
    jsonb_build_object('title', 'Bath day', 'summary', 'Save on a bath', 'terms', 'One per visit', 'open_ended', true,
      'redemption_instructions', 'Show the code', 'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                     'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_draft);
  select a.draft_revision into r from public.acknowledge_structured_offer_terms(v, r) a;
  insert into t(k, v, n) values (p_k, v, r) on conflict (k) do update set v = excluded.v, n = excluded.n;
end $$;
create function pg_temp.publish(p_k text) returns text language sql as
  $$ select p.version_status from t, public.publish_structured_offer(t.v, t.n) p where t.k = p_k $$;

-- No terms are open in what ships -------------------------------------------
select is((select count(*)::int from private.business_terms_versions where status = 'published' and version <> 'local-test'), 0,
  'the migrations publish no business terms');
update private.business_terms_versions set status = 'retired' where status = 'published';

set local role authenticated;
select pg_temp.be('01');
insert into t(k, v) select 'shop', pg_temp.new_shop('BA1 Shop');
select is((select status::text from public.organizations where id = pg_temp.id('shop')), 'draft', 'a new business is not active');
select is((select terms_published::text || '/' || can_accept::text from public.business_terms_status(pg_temp.id('shop'))),
  'false/false', 'draft terms are shown as not open');
select throws_ok(format('select * from public.accept_business_terms(%L, %L, true)', pg_temp.id('shop'), '2026-12-29-draft'),
  '23514', null, 'draft terms cannot be accepted');
select throws_ok(format('select * from public.create_structured_offer(%L, %L)', pg_temp.id('shop'), 'pets'),
  '42501', null, 'a waiting business cannot start an offer');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'BA1 Direct', 'active')$$,
  '42501', null, 'a direct insert cannot be active');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status, is_demo)
  values ('10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'BA1 Direct', 'draft', true)$$,
  '42501', null, 'or marked as demo data');
select throws_ok(format('update public.organizations set status = %L where id = %L', 'active', pg_temp.id('shop')),
  '42501', null, 'the owner cannot set the status');

-- Acceptance ----------------------------------------------------------------
reset role;
insert into private.business_terms_versions(version, title, body, status, published_at) values ('ba1-test', 'T', 'B', 'published', now());
select throws_ok($$update private.business_terms_versions set body = 'changed' where version = 'ba1-test'$$, '42501', null,
  'published terms cannot be edited');
set local role authenticated;
select pg_temp.be('02');
select throws_ok(format('select * from public.accept_business_terms(%L, %L, true)', pg_temp.id('shop'), 'ba1-test'),
  '42501', null, 'someone else cannot accept');
select throws_ok(format('select * from public.business_terms_status(%L)', pg_temp.id('shop')), '42501', null, 'or read the status');
select pg_temp.be('01');
select throws_ok(format('select * from public.accept_business_terms(%L, %L, false)', pg_temp.id('shop'), 'ba1-test'),
  '22023', null, 'acceptance must be explicit');
select throws_ok(format('select * from public.accept_business_terms(%L, %L, null)', pg_temp.id('shop'), 'ba1-test'),
  '22023', null, 'a missing answer is not acceptance');

select throws_ok('select * from public.platform_organizations()', '42501', null, 'the platform list is admin only');
select lives_ok(format('select * from public.save_partner_profile(%L, %L, null, %L)', pg_temp.id('shop'),
  '{"public_description":"BA1 description","business_model":"physical"}', 'publish'), 'a waiting business can prepare its profile');
set local role anon;
select is((select count(*)::int from public.organization_partner_profiles where organization_id = pg_temp.id('shop'))
  + (select count(*)::int from public.public_partner_profile(pg_temp.id('shop')))
  + (select count(*)::int from public.public_partner_directory() where organization_id = pg_temp.id('shop')), 0,
  'a waiting business is not public');
set local role authenticated;
select is((select organization_status from public.accept_business_terms(pg_temp.id('shop'), 'ba1-test', true)), 'active',
  'accepting the published terms activates the business');
reset role;
select results_eq(format('select accepted_by, terms_version, accepted_at is not null from private.organization_terms_acceptances where organization_id = %L', pg_temp.id('shop')),
  $$values ('10000000-0000-0000-0000-000000000001'::uuid, 'ba1-test'::text, true)$$, 'who, when and which version are stored');
select is((select count(*)::int from private.audit_events where action = 'organization.accept_terms' and target_id = pg_temp.id('shop')), 1,
  'the acceptance is audited');
set local role anon;
select is((select count(*)::int from public.organization_partner_profiles where organization_id = pg_temp.id('shop'))
  + (select count(*)::int from public.public_partner_profile(pg_temp.id('shop'))), 2, 'an active business is public');

-- Screening -----------------------------------------------------------------
set local role authenticated;
select lives_ok(format('select * from public.set_organization_market_side(%L, %L, %L)', pg_temp.id('shop'), 'pets', 'activate'), 'the shop joins Pets');
select pg_temp.draft('clean', pg_temp.id('shop'), '{}');
select is(pg_temp.publish('clean'), 'published', 'a clean offer goes live at once');

create function pg_temp.flag(p_draft jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.draft('probe', pg_temp.id('shop'), p_draft);
  return pg_temp.publish('probe');
end $$;
select is(pg_temp.flag('{"summary":"Order at myshop.com today"}'), 'held', 'a link is held');
select is(pg_temp.flag('{"terms":"Call 248-555-0100 first"}'), 'held', 'a phone number is held');
select is(pg_temp.flag('{"title":"Free beer with a bath"}'), 'held', 'a restricted product is held');
select is(pg_temp.flag('{"summary":"We donate to the shelter"}'), 'held', 'a donation claim is held');
select is(pg_temp.flag('{"summary":"In partnership with the city"}'), 'held', 'a partnership claim is held');
select is(pg_temp.flag('{"summary":"This chew cures arthritis"}'), 'held', 'a medical claim is held');
select is(pg_temp.flag('{"title":"Free nail trim","terms":"Requires a $50 purchase"}'), 'held', 'a free claim that hides its condition is held');
select is(pg_temp.flag('{"title":"Free nail trim with any bath","terms":"Requires a bath purchase"}'), 'published', 'a free claim that states its condition is fine');
select is(pg_temp.flag('{"title":"Grain-free treats for $5 off"}'), 'published', 'ordinary pet wording is fine');
select is(pg_temp.flag('{"benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":9500}}}'),
  'held', 'an implausible value is held');

select is(pg_temp.flag(jsonb_build_object('summary', 'whis' || chr(8206) || 'key ' || chr(847) || 'night')), 'held', 'hidden characters do not split a word');
insert into t(k, v) values ('event', 'ba100000-0000-4000-8000-0000000000e1');
reset role;
insert into public.events(id, created_by, organization_id, title, summary, audience, category, status, published_at, starts_at)
  values (pg_temp.id('event'), '10000000-0000-0000-0000-000000000001', pg_temp.id('shop'), 'Free vodka night', 'An event', 'both', 'community', 'active', now(), now() + interval '9 days');
insert into public.event_participants(event_id, organization_id, role, created_by)
  values (pg_temp.id('event'), pg_temp.id('shop'), 'vending', '10000000-0000-0000-0000-000000000001');
set local role authenticated;
select is(pg_temp.flag(jsonb_build_object('event_id', pg_temp.id('event'))), 'held', 'the linked event title is screened');
select lives_ok(format('update public.events set title = %L where id = %L', 'Adoption day', pg_temp.id('event')), 'an event title can change');
select is(pg_temp.flag(jsonb_build_object('event_id', pg_temp.id('event'))), 'published', 'a plain event title is fine');
select throws_ok(format('update public.events set title = %L where id = %L', 'Free vodka night', pg_temp.id('event')), '23514', null,
  'and is checked again when it changes under a live offer');
select is(pg_temp.flag('{"benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":9500}}}'),
  'held', 'the probe is held again');

select pg_temp.draft('held', pg_temp.id('shop'), '{"summary":"Gives back to pets"}');
select is(pg_temp.publish('held'), 'held', 'the flagged offer is held');
select is(pg_temp.publish('held'), 'held', 'publishing again changes nothing');
select ok((select hold_status = 'held' and cardinality(reasons) = 1 from public.organization_offer_holds(pg_temp.id('shop')) where offer_version_id = pg_temp.id('held')),
  'the business sees the reason');
select ok(not exists (select 1 from public.public_structured_offers(pg_temp.id('shop')) where offer_version_id = pg_temp.id('held')), 'a held offer is not public');
select throws_ok('select * from public.platform_held_offers()', '42501', null, 'the held queue is admin only');

-- Platform decisions ---------------------------------------------------------
select pg_temp.be('05');
insert into t(k, v) select 'hold', hold_id from public.platform_held_offers() where offer_version_id = pg_temp.id('held');
select throws_ok(format('select * from public.platform_review_held_offer(%L, %L, %L)', pg_temp.id('hold'), 'approve', ' '), '22023', null, 'a decision needs a reason');
select is((select version_status from public.platform_review_held_offer(pg_temp.id('hold'), 'approve', 'Checked with the owner')), 'published', 'an approved offer goes live');
insert into t(k, v) select 'hold2', hold_id from public.platform_held_offers() where offer_version_id = pg_temp.id('probe');
select is((select hold_status from public.platform_review_held_offer(pg_temp.id('hold2'), 'reject', 'Too large')), 'rejected', 'a held offer can be rejected');
select pg_temp.be('01');
select throws_ok($$select pg_temp.publish('probe')$$, '23514', null, 'a rejected draft must change before it is published again');

-- A revision held while the live offer is paused -------------------------------
insert into t(k, v) select 'revision', offer_version_id from public.start_structured_offer_revision(
  (select offer_id from public.offer_versions where id = pg_temp.id('clean')));
update t set n = (select draft_revision from public.offer_versions where id = pg_temp.id('revision')) where k = 'revision';
update t set n = (select d.draft_revision from public.save_structured_offer_draft(pg_temp.id('revision'), t.n,
  '{"title":"Bath day","summary":"Text us first","terms":"One per visit","details":"Call 248-555-0100","open_ended":true,"redemption_instructions":"Show the code","standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}') d) where k = 'revision';
update t set n = (select a.draft_revision from public.acknowledge_structured_offer_terms(pg_temp.id('revision'), t.n) a) where k = 'revision';
select is(pg_temp.publish('revision'), 'held', 'a flagged revision is held and the live version stays');
select lives_ok(format('select * from public.set_structured_offer_status(%L, %L)', (select offer_id from public.offer_versions where id = pg_temp.id('clean')), 'pause'), 'the business pauses its offer');
select pg_temp.be('05');
insert into t(k, v) select 'hold3', hold_id from public.platform_held_offers() where offer_version_id = pg_temp.id('revision');
select throws_ok(format('select * from public.platform_review_held_offer(%L, %L, %L)', pg_temp.id('hold3'), 'approve', 'Looks fine'), '23514', null,
  'approval does not restart an offer the business paused');
select pg_temp.be('01');
do $$ begin perform public.set_structured_offer_status((select offer_id from public.offer_versions where id = pg_temp.id('clean')), 'resume'); end $$;

-- A claimed code while the business is suspended ------------------------------
insert into t(k, s) select 'code', redeem_code from public.claim_structured_offer(
  (select offer_id from public.offer_versions where id = pg_temp.id('clean')), '30000000-0000-0000-0000-000000000001');
select lives_ok($$select * from public.validate_redemption_code((select s from t where k = 'code'))$$, 'the code checks while the business is active');
select pg_temp.be('05');
select is((select status from public.platform_set_organization_status(pg_temp.id('shop'), 'suspend', 'Testing')), 'suspended', 'the platform can suspend');
select pg_temp.be('01');
select throws_like($$select * from public.validate_redemption_code((select s from t where k = 'code'))$$, 'This business is paused%', 'the code check is blocked');
select throws_like($$select public.confirm_redemption((select s from t where k = 'code'))$$, 'This business is paused%', 'the confirmation is blocked');
select pg_temp.be('02');
select is((select count(*)::int from public.offer_versions v where v.id = pg_temp.id('clean'))
  + (select count(*)::int from public.public_partner_profile(pg_temp.id('shop'))), 0, 'a suspended business is not public');
set local role anon;
select is((select count(*)::int from public.event_participants where event_id = pg_temp.id('event')), 0, 'its event links are not public');
set local role authenticated;
select pg_temp.be('01');
insert into t(k, v) values ('second', 'ba100000-0000-4000-8000-000000000009');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status)
  values (pg_temp.id('second'), '10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'BA1 Second Shop', 'draft');
insert into public.organization_memberships(organization_id, user_id, role) values (pg_temp.id('second'), '10000000-0000-0000-0000-000000000001', 'owner');
reset role;
insert into public.organization_memberships(organization_id, user_id, role, status) values (pg_temp.id('second'), '10000000-0000-0000-0000-000000000003', 'owner', 'active');
set local role authenticated;
select pg_temp.be('03');
select is((select organization_status from public.accept_business_terms(pg_temp.id('second'), 'ba1-test', true)), 'submitted',
  'a business with an owner whose other business is suspended waits for the platform');
select pg_temp.be('05');
select is((select status from public.platform_set_organization_status(pg_temp.id('shop'), 'reinstate', 'Resolved')), 'active', 'the platform can reinstate');
select is((select status from public.platform_set_organization_status(pg_temp.id('second'), 'reject', 'Not a business')), 'rejected', 'the platform can reject');
select is((select status from public.platform_set_organization_status(pg_temp.id('second'), 'reinstate', 'It is one')), 'submitted', 'a rejected business goes back to waiting');
select is((select status from public.platform_set_organization_status(pg_temp.id('second'), 'approve', 'Spoke with the owner')), 'active', 'and approve a waiting business');
select throws_ok(format('select * from public.platform_deactivate_membership(%L, %L, %L)', pg_temp.id('shop'), '10000000-0000-0000-0000-000000000001', 'Left'),
  '23514', null, 'the only owner cannot be removed');
reset role;
insert into public.organization_memberships(organization_id, user_id, role, status) values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000002', 'member', 'active');
set local role authenticated;
select is((select status from public.platform_deactivate_membership(pg_temp.id('shop'), '10000000-0000-0000-0000-000000000002', 'Left')), 'revoked', 'staff can be made inactive');
reset role;
insert into public.organization_memberships(organization_id, user_id, role, status) values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000003', 'administrator', 'active');
set local role authenticated;
select pg_temp.be('03');
select throws_ok(format('update public.organization_memberships set status = %L where organization_id = %L and user_id = %L', 'active', pg_temp.id('shop'), '10000000-0000-0000-0000-000000000002'),
  '42501', null, 'and only the platform can restore them');
select throws_ok(format('update public.organization_memberships set role = %L where organization_id = %L and user_id = %L', 'owner', pg_temp.id('shop'), '10000000-0000-0000-0000-000000000003'),
  '42501', null, 'an administrator cannot become an owner on their own');
select pg_temp.be('05');

-- Claimed listings ------------------------------------------------------------
reset role;
insert into public.organization_directory_listings(id, display_name, organization_type_code, city, state_province, source_system_id, provenance_code, created_by)
  select x.id::uuid, x.n, x.k, x.c, x.st, (select id from public.source_systems where code = 'manual'), 'platform_admin', '10000000-0000-0000-0000-000000000005' from (values
  ('ba100000-0000-4000-8000-000000000001', 'BA1 Claimed Shelter', 'shelter', 'Royal Oak', 'MI'),
  ('ba100000-0000-4000-8000-000000000002', 'BA1 Claimed Shop', 'pet_business', 'Royal Oak', 'MI')) x(id, n, k, c, st);
-- A shelter claim is approved by its listed email.
update public.organization_directory_listings set public_email = 'shelter-admin@example.invalid' where id = 'ba100000-0000-4000-8000-000000000001';
insert into public.organization_access_requests(id, requester_id, directory_listing_id, request_type, status, reason) values
  ('ba200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'ba100000-0000-4000-8000-000000000001', 'ownership_claim', 'pending', 'Mine'),
  ('ba200000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000002', 'ba100000-0000-4000-8000-000000000002', 'ownership_claim', 'pending', 'Mine');
insert into t(k, v) select 'shelter', private.cl04_approve_claim('ba200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000005', 'business_email_domain');
insert into t(k, v) select 'claimed', private.cl04_approve_claim('ba200000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000005', 'phone_callback');
set local role authenticated;
select pg_temp.be('02');
select is((select organization_status from public.accept_business_terms(pg_temp.id('claimed'), 'ba1-test', true)), 'active',
  'a claimed business goes live with the same step');
select pg_temp.be('04');
select throws_ok(format('select * from public.accept_business_terms(%L, %L, true)', pg_temp.id('shelter'), 'ba1-test'), '22023', null,
  'business terms do not activate a shelter');
select pg_temp.be('05');
select is((select status from public.platform_set_organization_status(pg_temp.id('shelter'), 'approve', 'Verified by phone')), 'active', 'the platform approves the claimed shelter');
select pg_temp.be('04');
select is((select status from public.record_adoption_activation(pg_temp.id('shelter'), '{"source_adoption_id":"BA1-1","source_animal_id":"BA1-A","adopter_email":"ba1@example.invalid","adopter_name":"Sam Adopter","pet_name":"Biscuit","species":"dog","adoption_date":"2026-12-01","consent_basis":"adopter_requested"}')),
  'staged', 'the approved claimed shelter can record an adoption');

select * from finish();
rollback;

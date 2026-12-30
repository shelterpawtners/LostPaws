-- Phase 2 offer and redemption engine, on the structured offer path (R3b removed
-- the legacy commands; duplicate_partner_offer has no replacement and its check
-- went with it). Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- Partner A (user 3) runs a non-demo test business and the seeded demo business.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d550000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'Phase 2 QA Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d550000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d550000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003'),
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')
on conflict (organization_id, market_side) do nothing;
create temp table t(k text primary key, offer_id uuid, version_id uuid, rev integer, code text, claim_id uuid, redemption_id uuid);
grant all on t to authenticated;
create function pg_temp.draft(p_title text, p_extra jsonb default '{}') returns jsonb language sql as $f$
  select jsonb_build_object('title', p_title, 'open_ended', true, 'summary', 'A clear test offer.', 'details', 'For local testing only.',
    'terms', 'Appointment required.', 'redemption_instructions', 'Show the private code at checkout.',
    'disclosure', 'Partner-published offer.', 'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                   'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_extra
$f$;
create function pg_temp.publish(p_k text) returns text language plpgsql as $f$
declare r record;
begin
  select * into r from t where k = p_k;
  perform public.acknowledge_structured_offer_terms(r.version_id, r.rev);
  return (select version_status from public.publish_structured_offer(r.version_id, r.rev + 1));
end $f$;
grant execute on function pg_temp.draft(text, jsonb), pg_temp.publish(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
insert into t(k, offer_id, version_id, rev) select 'main', offer_id, offer_version_id, draft_revision
from public.create_structured_offer('2d550000-0000-4000-8000-000000000001', 'pets', pg_temp.draft('Grooming welcome'));
select is((select count(*) from public.offers where organization_id='2d550000-0000-4000-8000-000000000001')::bigint,1::bigint,'Partner can create an offer');
select is((select claim_window_days from public.offer_versions where id=(select version_id from t where k='main')),30,'claim window defaults to 30 days');
select is((select eligibility_kind from public.offer_versions where id=(select version_id from t where k='main')),'all_pets','all-pet eligibility is explicit');
select is((select applicability from public.offer_locations where offer_version_id=(select version_id from t where k='main')),'online','online applicability is preserved');
select lives_ok($$select * from public.create_structured_offer('2d550000-0000-4000-8000-000000000001', 'pets', '{"title":"Second","summary":"Second simultaneous offer"}')$$,'multiple offers per organization work');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select throws_ok($$select * from public.save_structured_offer_draft((select version_id from t where k='main'), (select rev from t where k='main'), '{"title":"Attack"}')$$,
  '42501',null,'Partner B cannot edit Partner A offer');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is(pg_temp.publish('main'),'published','complete offer publishes');
insert into t(k, offer_id, version_id, rev) select 'demo', offer_id, offer_version_id, draft_revision
from public.create_structured_offer('20000000-0000-0000-0000-000000000001', 'pets', pg_temp.draft('Demo grooming welcome'));
select pg_temp.publish('demo');
select ok((select is_demo from public.offers where id=(select offer_id from t where k='demo')),'offer created for a demo organization inherits demo state');
select is((select count(*) from public.public_structured_offers() where offer_id=(select offer_id from t where k='demo'))::bigint,0::bigint,'published demo offer is excluded from public results');

insert into t(k, offer_id, version_id, rev) select 'v2', (select offer_id from t where k='main'), offer_version_id, draft_revision
from public.start_structured_offer_revision((select offer_id from t where k='main'));
update t set rev = (select draft_revision from public.save_structured_offer_draft(version_id, rev,
  '{"title":"Grooming welcome v2","terms":"New terms remain traceable.","starts_at":"2099-01-01T00:00:00Z","applicability":"all_organization_locations"}'))
where k = 'v2';
-- v2 is an in-store offer, so the shop confirms its address first (SA-1).
select from public.save_business_address('2d550000-0000-4000-8000-000000000001', '100 Test Street', 'Royal Oak', 'MI', '48067');
select is((select title from public.offer_versions where id=(select version_id from t where k='main')),'Grooming welcome','published historical version remains unchanged');
select is((select count(*) from public.offer_versions where offer_id=(select offer_id from t where k='main'))::bigint,2::bigint,'material edit creates a new version');
select is(pg_temp.publish('v2'),'scheduled','future offer is scheduled');
select is((select count(*) from public.public_structured_offers() where offer_id=(select offer_id from t where k='main'))::bigint,0::bigint,'scheduled offer is excluded from active public results');
select throws_ok($$select * from public.create_structured_offer('2d550000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Bad dates","summary":"Invalid","starts_at":"2030-02-02T00:00:00Z","ends_at":"2030-01-01T00:00:00Z"}')$$,'22023',null,'invalid date range is rejected');

-- A one-unit offer exercises claim and redemption.
insert into t(k, offer_id, version_id, rev) select 'one', offer_id, offer_version_id, draft_revision
from public.create_structured_offer('2d550000-0000-4000-8000-000000000001', 'pets',
  pg_temp.draft('One-unit welcome', '{"availability_limit":1,"per_guardian_limit":1}'));
select pg_temp.publish('one');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
with c as (select * from public.claim_structured_offer((select offer_id from t where k='one'), '30000000-0000-0000-0000-000000000001')) update t set claim_id=c.claim_id,code=c.redeem_code from c where k='one';
select is((select status from public.offer_claims where id=(select claim_id from t where k='one')),'claimed','claim is distinct from utilization');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select throws_ok($$select * from public.claim_structured_offer((select offer_id from t where k='one'), '30000000-0000-0000-0000-000000000002')$$,'23514','Offer inventory is no longer available','finite inventory cannot oversubscribe');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select is((select count(*) from public.validate_redemption_code((select code from t where k='one')))::bigint,0::bigint,'cross-Partner code validation reveals nothing');
-- D5: a code of another business reads exactly like a wrong code.
select throws_ok(format($$select public.confirm_redemption('%s',null)$$,(select code from t where k='one')),'P0001','Code is invalid, expired, or already used','cross-Partner redemption is denied');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
-- D5: the business validates a code before confirming it.
select count(*) from t, public.validate_redemption_code(t.code) where t.k='one';
update t set redemption_id=public.confirm_redemption(code,null) where k='one';
select is((select status from public.offer_claims where id=(select claim_id from t where k='one')),'utilized','confirmation marks the claim utilized');
select throws_ok(format($$select public.confirm_redemption('%s',null)$$,(select code from t where k='one')),'P0001',null,'opaque code replay is rejected');
select lives_ok(format($$select public.reverse_redemption('%s','Partner correction')$$,(select redemption_id from t where k='one')),'reversal is append-audited');

select * from finish();
rollback;

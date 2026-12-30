-- PawsPort P4 (#558): the claimed-offer read behind every offer stamp.
-- Synthetic, non-demo data; everything is rolled back.
--   Users (seed): 1 primary Guardian of pet 3...1, 2 co-Guardian (added here),
--   7 former Guardian (added here), 6 business owner.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

select ok(not has_function_privilege('anon', 'public.pawsport_claim(uuid,text)', 'execute'),
  'anonymous callers cannot read a claim');

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'P4 Stamp Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2f400000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, ended_at, end_reason) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active', now() - interval '30 days', null, null),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000007', 'co_guardian', 'ended', now() - interval '50 days', now() - interval '40 days', 'left');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'offer_v', offer_version_id from public.create_structured_offer('2f400000-0000-4000-8000-000000000001', 'pets',
  '{"title":"P4 bath","summary":"S","terms":"Weekdays only","redemption_instructions":"Show the code at the desk","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
    "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms(v, (select draft_revision from public.offer_versions where id = v)) from t_ids;
select version_status from t_ids, public.publish_structured_offer(v, (select draft_revision from public.offer_versions where id = v));
insert into t_ids select 'offer', offer_id from public.offer_versions where id = (select v from t_ids where k = 'offer_v');

-- Guardian A claims for the pet; the co-Guardian claims separately.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'a', claim_id from public.claim_structured_offer((select v from t_ids where k = 'offer'), '30000000-0000-0000-0000-000000000001');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'b', claim_id from public.claim_structured_offer((select v from t_ids where k = 'offer'), '30000000-0000-0000-0000-000000000001');

set local role postgres;
create temp table t_codes as select t.k, c.claim_code from t_ids t join public.offer_claims c on c.id = t.v where t.k in ('a', 'b');
grant all on t_codes to authenticated;

-- The claiming Guardian reads it by its stamp code, in any case.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select claim_id, display_state, offer_terms, redemption_instructions
                    from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'a'))$$,
  $$select (select v from t_ids where k = 'a'), 'claimed'::text, 'Weekdays only'::text, 'Show the code at the desk'::text$$,
  'the Guardian reads their claim with its terms and redemption instructions');
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001',
            lower(' ' || (select claim_code from t_codes where k = 'a') || ' '))), 1, 'the code is read in any case and trimmed');
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'b'))), 0,
  'a co-Guardian''s claim is not shown to the other Guardian');
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', 'SPX-2222-222')), 0, 'an unknown code returns no row');
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', 'not a code')), 0, 'a malformed code returns no row');
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000099', (select claim_code from t_codes where k = 'a'))), 0,
  'the code does not open under another pet');
select ok(not exists (select 1 from pg_catalog.pg_proc p, unnest(p.proargnames) a(n)
                      where p.proname = 'pawsport_claim' and a.n ilike '%redeem%code%'),
  'the read never returns the private redemption code');

-- Redeemed claims show their redemption time.
set local role postgres;
update public.offer_claims set status = 'utilized' where id = (select v from t_ids where k = 'a');
insert into public.redemptions(claim_id, offer_id, offer_version_id, guardian_id, pet_id, partner_organization_id, status, confirmed_at)
select c.id, c.offer_id, c.offer_version_id, c.guardian_id, c.pet_id, '2f400000-0000-4000-8000-000000000001', 'confirmed', '2026-12-01T12:00:00Z'
from public.offer_claims c where c.id = (select v from t_ids where k = 'a');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select display_state, redeemed_at from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'a'))$$,
  $$values ('redeemed'::text, '2026-12-01T12:00:00Z'::timestamptz)$$, 'a redeemed claim shows Redeemed and its time');

-- Refused: the co-Guardian reads only their own; former Guardian and business read nothing.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'b'))), 1,
  'the co-Guardian reads their own claim');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'a'))), 0,
  'a former Guardian reads nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.pawsport_claim('30000000-0000-0000-0000-000000000001', (select claim_code from t_codes where k = 'a'))), 0,
  'the business reads nothing through the Guardian route');

select * from finish();
rollback;

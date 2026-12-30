-- R5 CB10 (#442): PawsPort offer history and summary (PP-2, approved on #398
-- with P-PP2-1 = own claims only). Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Privileges
select ok(not has_function_privilege('anon', 'public.pawsport_offer_history(uuid,text,timestamptz,integer,uuid)', 'execute')
          and not has_function_privilege('anon', 'public.pawsport_offer_summary(uuid)', 'execute'),
  'anonymous callers cannot run the history or summary');
select ok(not has_function_privilege('authenticated', 'private.pp2_claim_facts()', 'execute'),
  'the shared claim-facts helper is private');

-- Fixture: one business selling to both sides, with a logo.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo, logo_path) values
  ('2cb10000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'PP2 Stamp Shop', 'active', false,
   '2cb10000-0000-4000-8000-000000000001/logo.png');
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2cb10000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2cb10000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'),
  ('2cb10000-0000-4000-8000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
-- Guardian B is a co-Guardian of Guardian A's pet.
insert into public.guardianships(pet_id, guardian_id, relationship, status) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'co_guardian', 'active');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'pets_v', offer_version_id from public.create_structured_offer('2cb10000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Pet bath","summary":"S","terms":"T","redemption_instructions":"Ask","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
    "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
insert into t_ids select 'people_v', offer_version_id from public.create_structured_offer('2cb10000-0000-4000-8000-000000000001', 'people',
  '{"title":"Coffee","summary":"S","terms":"T","redemption_instructions":"Ask","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
    "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":500},"certified":{"kind":"percent_off","percent_bps":1000}}}');
select public.acknowledge_structured_offer_terms(v, (select draft_revision from public.offer_versions where id = v)) from t_ids;
select version_status from t_ids, public.publish_structured_offer(v, (select draft_revision from public.offer_versions where id = v));
insert into t_ids select 'pets', offer_id from public.offer_versions where id = (select v from t_ids where k = 'pets_v');
insert into t_ids select 'people', offer_id from public.offer_versions where id = (select v from t_ids where k = 'people_v');

-- Real claims through the claim RPC.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'c1', claim_id from public.claim_structured_offer((select v from t_ids where k = 'pets'), '30000000-0000-0000-0000-000000000001');
insert into t_ids select 'c2', claim_id from public.claim_structured_offer((select v from t_ids where k = 'people'));
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'c9', claim_id from public.claim_structured_offer((select v from t_ids where k = 'pets'), '30000000-0000-0000-0000-000000000001');

-- Claim and redemption states as the redemption and expiry paths leave them.
set local role postgres;
insert into t_ids values ('c3', gen_random_uuid()), ('c4', gen_random_uuid()), ('c5', gen_random_uuid()),
                         ('c6', gen_random_uuid()), ('c7', gen_random_uuid()), ('c8', gen_random_uuid());
insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, claimed_at, expires_at)
select (select v from t_ids where k = x.k), (select v from t_ids where k = x.offer), (select v from t_ids where k = x.offer || '_v'),
       '10000000-0000-0000-0000-000000000001', x.pet, x.status, now() - x.age, x.expires
from (values ('c3', 'pets', null::uuid, 'utilized', interval '1 day', null::timestamptz),
             ('c4', 'pets', null, 'utilized', interval '2 days', null),
             ('c5', 'pets', null, 'claimed', interval '3 days', null),
             ('c6', 'pets', null, 'cancelled', interval '4 days', null),
             ('c7', 'pets', null, 'claimed', interval '5 days', now() - interval '1 day'),
             ('c8', 'people', '30000000-0000-0000-0000-000000000001'::uuid, 'claimed', interval '6 days', null)) x(k, offer, pet, status, age, expires);
update public.offer_claims set status = 'utilized' where id = (select v from t_ids where k = 'c1');
insert into public.redemptions(claim_id, offer_id, offer_version_id, guardian_id, pet_id, partner_organization_id, status, confirmed_at)
select c.id, c.offer_id, c.offer_version_id, c.guardian_id, c.pet_id, '2cb10000-0000-4000-8000-000000000001', x.status,
       case when x.status <> 'disputed' then '2026-12-01T12:00:00Z'::timestamptz end
from (values ('c1', 'confirmed'), ('c3', 'confirmed'), ('c4', 'reversed'), ('c5', 'disputed')) x(k, status)
join public.offer_claims c on c.id = (select v from t_ids where k = x.k);

-- Guardian A: own claims only, each with its state and attribution.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select k, attribution, display_state from public.pawsport_offer_history(p_limit => 100) h
                    join t_ids on t_ids.v = h.claim_id order by k$$,
  $$values ('c1'::text, 'pet'::text, 'redeemed'::text), ('c2', 'household', 'claimed'), ('c3', 'household', 'redeemed'),
           ('c4', 'household', 'reversed'), ('c5', 'household', 'disputed'), ('c6', 'household', 'cancelled'),
           ('c7', 'household', 'expired'), ('c8', 'household', 'claimed')$$,
  'a Guardian sees exactly their own claims, each with one state and one attribution');
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100)
           where claim_id = (select v from t_ids where k = 'c9')), 0, 'a co-Guardian''s claim for the same pet is not shown');
select is((select redeemed_at from public.pawsport_offer_history(p_limit => 100) where claim_id = (select v from t_ids where k = 'c3')),
  '2026-12-01T12:00:00Z'::timestamptz, 'a redeemed claim carries the confirmation time');
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100)
           where display_state <> 'redeemed' and redeemed_at is not null), 0, 'only redeemed claims carry a redemption time (a reversal clears it)');
select is((select available_until from public.pawsport_offer_history(p_limit => 100) where claim_id = (select v from t_ids where k = 'c7')),
  (select expires_at from public.offer_claims where id = (select v from t_ids where k = 'c7')), 'available_until is the claim expiry when the offer is open ended');
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100)
           where business_logo_path = '2cb10000-0000-4000-8000-000000000001/logo.png'), 8, 'every row carries the business logo');
select is((select count(*)::integer from public.pawsport_offer_history(p_attribution => 'household', p_limit => 100)), 7,
  'the household filter returns People-side claims and claims without a pet');
select is((select array_agg(claim_id) from public.pawsport_offer_history(p_attribution => 'pet', p_limit => 100)),
  array[(select v from t_ids where k = 'c1')], 'the pet filter returns only Pets-side claims that named a pet');
select is((select array_agg(claim_id order by claim_id) from public.pawsport_offer_history(p_pet_id => '30000000-0000-0000-0000-000000000001', p_limit => 100)),
  (select array_agg(v order by v) from t_ids where k in ('c1', 'c8')), 'the pet filter returns the Guardian''s own claims for that pet, never double counted');

-- As claimed: identical to offer_claim_details.
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100) h
           full join public.offer_claim_details() d on d.claim_id = h.claim_id
           where row(h.claim_id, h.status, h.claimed_at, h.expires_at, h.offer_id, h.offer_version_id, h.version_number,
                     h.offer_published_at, h.offer_title, h.offer_summary, h.offer_details, h.offer_terms, h.offer_disclosure,
                     h.business_name, h.redemption_instructions, h.applicability, h.offer_starts_at, h.offer_ends_at,
                     h.offer_open_ended, h.scope_kind, h.scope_group_name, h.scope_item_names, h.claimed_item_name,
                     h.tier_applied, h.benefit, h.pet_id, h.pet_name, h.pet_photo_path)
                 is distinct from
                 row(d.claim_id, d.status, d.claimed_at, d.expires_at, d.offer_id, d.offer_version_id, d.version_number,
                     d.offer_published_at, d.offer_title, d.offer_summary, d.offer_details, d.offer_terms, d.offer_disclosure,
                     d.business_name, d.redemption_instructions, d.applicability, d.offer_starts_at, d.offer_ends_at,
                     d.offer_open_ended, d.scope_kind, d.scope_group_name, d.scope_item_names, d.claimed_item_name,
                     d.tier_applied, d.benefit, d.pet_id, d.pet_name, d.pet_photo_path)), 0,
  'every as-claimed column equals offer_claim_details for the same claim');

-- Paging is stable, including claims made at the same instant (c1 and c2).
create temp table t_pages(n serial, claim_id uuid, claimed_at timestamptz);
insert into t_pages(claim_id, claimed_at) select claim_id, claimed_at from public.pawsport_offer_history(p_limit => 3);
insert into t_pages(claim_id, claimed_at) select h.claim_id, h.claimed_at
  from (select * from t_pages order by n desc limit 1) last, public.pawsport_offer_history(p_before => last.claimed_at, p_before_claim_id => last.claim_id, p_limit => 3) h;
insert into t_pages(claim_id, claimed_at) select h.claim_id, h.claimed_at
  from (select * from t_pages order by n desc limit 1) last, public.pawsport_offer_history(p_before => last.claimed_at, p_before_claim_id => last.claim_id, p_limit => 3) h;
select is((select array_agg(claim_id order by n) from t_pages),
  (select array_agg(claim_id) from public.pawsport_offer_history(p_limit => 100)), 'three pages of three equal one page of all, in order, without gaps or repeats');
select is((select count(*)::integer from public.pawsport_offer_history(p_before => (select claimed_at from public.offer_claims where id = (select v from t_ids where k = 'c3')))),
  5, 'p_before alone returns only older claims');

-- Summary: counts only, own claims only.
select results_eq($$select open_claims, redeemed, expired, household_redeemed, pet_redeemed from public.pawsport_offer_summary()$$,
  $$values (2, 2, 1, 1, 1)$$, 'the summary counts open, redeemed and expired claims and splits redemptions by attribution');
select results_eq($$select open_claims, redeemed, expired, household_redeemed, pet_redeemed from public.pawsport_offer_summary('30000000-0000-0000-0000-000000000001')$$,
  $$values (1, 1, 0, 0, 1)$$, 'the summary for one pet counts only the Guardian''s own claims for it');
select is((select count(*)::integer from information_schema.routines r join information_schema.parameters p
           on p.specific_name = r.specific_name and p.specific_schema = r.specific_schema
           where r.routine_schema = 'public' and r.routine_name in ('pawsport_offer_history', 'pawsport_offer_summary')
             and p.parameter_mode = 'OUT' and (p.parameter_name ~ '(amount|minor|saving|currency|code)')), 0,
  'no money, savings or redemption-code columns are returned (OD-003)');

-- Guardian B (co-Guardian) sees only their own claim for the shared pet.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select array_agg(claim_id) from public.pawsport_offer_history(p_pet_id => '30000000-0000-0000-0000-000000000001')),
  array[(select v from t_ids where k = 'c9')], 'a co-Guardian sees only their own claim for the shared pet');
select results_eq($$select open_claims, redeemed from public.pawsport_offer_summary('30000000-0000-0000-0000-000000000001')$$,
  $$values (1, 0)$$, 'and their summary counts only that claim');

-- Someone who is not the pet's Guardian gets nothing for it; neither do the business or an administrator.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.pawsport_offer_history(p_pet_id => '30000000-0000-0000-0000-000000000001')), 0,
  'the pet filter gives another person no rows for someone else''s pet');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100)), 0, 'the business gets no Guardian claims');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select count(*)::integer from public.pawsport_offer_history(p_limit => 100)), 0, 'a platform administrator gets no Guardian claims');

-- Transfer: A leaves, B becomes primary. A keeps their history without the pet's name; B still sees none of it.
set local role postgres;
update public.guardianships set status = 'ended', ended_at = now(), end_reason = 'transferred'
where pet_id = '30000000-0000-0000-0000-000000000001' and ended_at is null;
insert into public.guardianships(pet_id, guardian_id, relationship, status, start_reason, started_at) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'primary', 'active', 'transfer', now() + interval '1 second');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select pet_id, pet_name, pet_photo_path, display_state from public.pawsport_offer_history(p_attribution => 'pet')$$,
  $$values ('30000000-0000-0000-0000-000000000001'::uuid, null::text, null::text, 'redeemed'::text)$$,
  'after a transfer the former Guardian keeps their stamp, without the pet''s name or photo');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select array_agg(claim_id) from public.pawsport_offer_history(p_pet_id => '30000000-0000-0000-0000-000000000001')),
  array[(select v from t_ids where k = 'c9')], 'the new primary Guardian does not see the previous Guardian''s history');

-- Input checks and signed-out callers.
select throws_ok($$select * from public.pawsport_offer_history(p_attribution => 'shelter')$$, '22023', null, 'an unknown attribution is refused');
select throws_ok($$select * from public.pawsport_offer_history(p_limit => 101)$$, '22023', null, 'more than 100 rows per page is refused');
select throws_ok($$select * from public.pawsport_offer_history(p_before_claim_id => gen_random_uuid())$$, '22023', null,
  'a tie-break id without p_before is refused');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.pawsport_offer_history()$$, '42501', null, 'a signed-out caller is refused (history)');
select throws_ok($$select * from public.pawsport_offer_summary()$$, '42501', null, 'a signed-out caller is refused (summary)');

select * from finish();
rollback;

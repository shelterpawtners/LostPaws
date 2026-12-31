-- D7 (#403): offer change history for the business, and claims "as claimed" for the Guardian.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2dc00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'D7 History Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2dc00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2dc00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2dc00000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
update public.profiles set full_name = 'Pat Owner' where id = '10000000-0000-0000-0000-000000000006';
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'v1', offer_version_id from public.create_structured_offer('2dc00000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Bath day","summary":"S","terms":"One per visit.","redemption_instructions":"Ask","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
insert into t_ids select 'offer', offer_id from public.offer_versions where id = (select v from t_ids where k = 'v1');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v1'), (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v1')));
select version_status from public.publish_structured_offer((select v from t_ids where k = 'v1'), (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v1')));

-- Guardian A claims version 1 with Demo Pet A.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'claim1', claim_id from public.claim_structured_offer((select v from t_ids where k = 'offer'), '30000000-0000-0000-0000-000000000001');

-- The business edits the live offer: new title, an end date, a bigger discount.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'v2', offer_version_id from public.start_structured_offer_revision((select v from t_ids where k = 'offer'));
select draft_revision from public.save_structured_offer_draft((select v from t_ids where k = 'v2'), (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v2')),
  '{"title":"Bath and brush day","ends_at":"2099-06-01T00:00:00Z",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1500},"certified":{"kind":"percent_off","percent_bps":2500}}}');
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v2'), (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v2')));
select version_status from public.publish_structured_offer((select v from t_ids where k = 'v2'), (select draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v2')));

-- Guardian A claims version 2 for the same pet.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'claim2', claim_id from public.claim_structured_offer((select v from t_ids where k = 'offer'), '30000000-0000-0000-0000-000000000001');

-- History (business)
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select results_eq($$select version_number, status, is_current, created_by_kind, created_by_name, published_at is not null
                    from public.structured_offer_history((select v from t_ids where k = 'offer'))$$,
  $$values (2, 'published'::text, true, 'member'::text, 'Pat Owner'::text, true),
           (1, 'archived'::text, false, 'member'::text, 'Pat Owner'::text, true)$$,
  'a business member sees every version, newest first, with who and when');
select is((select changed_fields from public.structured_offer_history((select v from t_ids where k = 'offer')) where version_number = 2),
  array['title', 'ends_at', 'open_ended', 'standard_benefit', 'certified_benefit'],
  'version 2 lists exactly the fields that changed');
select is((select changed_fields from public.structured_offer_history((select v from t_ids where k = 'offer')) where version_number = 1),
  null, 'the first version has nothing to compare with');
select results_eq($$select terms->>'title', terms->'standard_benefit'->>'percent_bps', (terms->>'open_ended')::boolean
                    from public.structured_offer_history((select v from t_ids where k = 'offer')) order by version_number$$,
  $$values ('Bath day'::text, '1000'::text, true), ('Bath and brush day'::text, '1500'::text, false)$$,
  'each version carries its terms for a side-by-side view');

select ok((select array_agg(action order by occurred_at, action) from public.structured_offer_change_events((select v from t_ids where k = 'offer')))
  @> array['structured_offer.create', 'structured_offer.acknowledge_terms', 'structured_offer.publish',
           'structured_offer.start_revision', 'structured_offer.save_draft'],
  'the change events list create, save, acknowledge, publish and revision');
select is((select count(*)::integer from public.structured_offer_change_events((select v from t_ids where k = 'offer'))
           where action = 'structured_offer.publish'), 2, 'both publishes are listed');
select ok((select details->'fields' ? 'title' and actor_kind = 'member' and actor_name = 'Pat Owner'
                  and offer_version_id = (select v from t_ids where k = 'v2')
           from public.structured_offer_change_events((select v from t_ids where k = 'offer'))
           where action = 'structured_offer.save_draft'),
  'a save names the fields sent, the person and the version');

-- Only the offer's business reads its history.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.structured_offer_history((select v from t_ids where k = 'offer'))$$,
  '42501', 'Offer not found or not authorized', 'another business cannot read the history');
select throws_ok($$select * from public.structured_offer_change_events((select v from t_ids where k = 'offer'))$$,
  '42501', 'Offer not found or not authorized', 'another business cannot read the change events');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.structured_offer_history((select v from t_ids where k = 'offer'))$$,
  '42501', 'Offer not found or not authorized', 'a Guardian cannot read the history');
select ok(not has_function_privilege('anon', 'public.structured_offer_history(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.structured_offer_change_events(uuid)', 'EXECUTE'),
  'anonymous callers cannot read history');

-- As claimed (Guardian)
select results_eq($$select version_number, offer_title, offer_terms, offer_open_ended, offer_ends_at, tier_applied,
                           benefit->>'percent_bps', pet_name, business_name
                    from public.offer_claim_details((select v from t_ids where k = 'claim1'))$$,
  $$values (1, 'Bath day'::text, 'One per visit.'::text, true, null::timestamptz, 'standard'::text, '1000'::text,
            'Demo Pet A'::text, 'D7 History Shop'::text)$$,
  'a claim shows the offer exactly as claimed, not as edited later');
select results_eq($$select version_number, offer_title, offer_ends_at, benefit->>'percent_bps', pet_name
                    from public.offer_claim_details((select v from t_ids where k = 'claim2'))$$,
  $$values (2, 'Bath and brush day'::text, '2099-06-01T00:00:00Z'::timestamptz, '1500'::text, 'Demo Pet A'::text)$$,
  'a later claim shows the version it claimed');
select results_eq($$select scope_kind, applicability, claimed_item_name from public.offer_claim_details((select v from t_ids where k = 'claim1'))$$,
  $$values ('all'::text, array['online']::text[], null::text)$$, 'the claimed scope is included');
select is((select array_agg(claim_id order by claimed_at desc, claim_id) from public.offer_claim_details()
           where offer_id = (select v from t_ids where k = 'offer')),
  (select array_agg(c.id order by c.claimed_at desc, c.id) from public.offer_claims c
   where c.offer_id = (select v from t_ids where k = 'offer') and c.guardian_id = '10000000-0000-0000-0000-000000000001'),
  'without an id the Guardian lists all their claims, newest first');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.offer_claim_details() where offer_id = (select v from t_ids where k = 'offer')),
  0, 'another Guardian lists none of them');
select is((select count(*)::integer from public.offer_claim_details((select v from t_ids where k = 'claim1'))),
  0, 'and cannot read one by id');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select is((select count(*)::integer from public.offer_claim_details((select v from t_ids where k = 'claim1'))),
  0, 'the business does not read Guardian claims here');
select ok(not has_function_privilege('anon', 'public.offer_claim_details(uuid)', 'EXECUTE'), 'anonymous callers cannot read claims');

-- Published versions stay frozen, so "as claimed" cannot drift.
set local role postgres;
select throws_ok($$update public.offer_versions set terms = 'Changed' where id = (select v from t_ids where k = 'v1')$$,
  '42501', 'Published terms of a bound offer version are immutable; create a new version', 'the claimed version cannot be edited');

select * from finish();
rollback;

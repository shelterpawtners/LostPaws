-- DB-1 A follow-up (#253): claim limits as business options on the offer form.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Limits Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d200000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d200000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'v1', offer_version_id from public.create_structured_offer('2d200000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Limited","open_ended":true,"summary":"S","terms":"T","redemption_instructions":"Ask","standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}},
    "per_guardian_limit":1,"per_pet_limit":2,"availability_limit":50}');
select results_eq($$select per_user_limit, per_pet_limit, availability_limit from public.offer_versions where id = (select v from t_ids where k = 'v1')$$,
  $$values (1, 2, 50)$$, 'the business sets limits on the offer form');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0, '{"per_guardian_limit":0}')$$,
  '22023', 'Limits are whole numbers of at least 1, or empty for no limit', 'a zero limit is refused');
select throws_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0, '{"per_pet_limit":1.5}')$$,
  '22023', 'Limit per pet must be a whole number', 'a fractional limit is refused');
select lives_ok($$select * from public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0, '{"per_pet_limit":null}')$$,
  'an empty limit means no limit');
select results_eq($$select offer->>'per_guardian_limit', offer->>'per_pet_limit', offer->>'availability_limit' from public.preview_structured_offer((select v from t_ids where k = 'v1'))$$,
  $$values ('1'::text, null::text, '50'::text)$$, 'the preview shows the limits');
select lives_ok($$select * from public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v1'), 1)$$, 'acknowledged');
select lives_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'v1'), 2)$$, 'published');
set local role anon;
select results_eq($$select per_guardian_limit, per_pet_limit, availability_limit from public.public_structured_offers('2d200000-0000-4000-8000-000000000001')$$,
  $$values (1, null::integer, 50)$$, 'the public list shows the limits');
set local role authenticated;
insert into t_ids select 'v2', offer_version_id from public.start_structured_offer_revision(
  (select offer_id from public.offer_versions where id = (select v from t_ids where k = 'v1')));
select results_eq($$select per_user_limit, availability_limit from public.offer_versions where id = (select v from t_ids where k = 'v2')$$,
  $$values (1, 50)$$, 'a revision copies the limits');

select * from finish();
rollback;

-- R5 CB11 (#442, #252 gaps): read-back for the offer lifecycle (draft,
-- publish, pause, revision, end) and the Partner profile publish and public
-- read, through the exact reads the pages use. Synthetic data only; rolled back.
-- Actors: 10..06 owner, 10..07 member, 10..03 another business, 10..01 Guardian.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2cb11000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'CB11 Lifecycle Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2cb11000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('2cb11000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2cb11000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
insert into public.organization_locations(organization_id, location_type, city, state_province, postal_code, is_primary, created_by) values
  ('2cb11000-0000-4000-8000-000000000001', 'physical', 'Royal Oak', 'MI', '48067', true, '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

-------------------------------------------------------------------------------
-- Offer lifecycle
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'v1', offer_version_id from public.create_structured_offer('2cb11000-0000-4000-8000-000000000001', 'pets',
  '{"title":"Nail trim","summary":"Quick trim","terms":"One per visit.","redemption_instructions":"Show the code","open_ended":true,
    "standard_price_minor":5000,"scope":{"kind":"all"},"reward_form":"greater_value",
    "benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
insert into t_ids select 'o', offer_id from public.offer_versions where id = (select v from t_ids where k = 'v1');

-- Draft: saved, reloadable by the business, invisible to everyone else.
select results_eq($$select status, title, draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v1')$$,
  $$values ('draft'::text, 'Nail trim'::text, 0)$$, 'a new offer reads back as a draft');
select lives_ok($$select public.save_structured_offer_draft((select v from t_ids where k = 'v1'), 0, '{"summary":"Quick trim, no appointment"}')$$,
  'the draft is edited');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select results_eq($$select summary, draft_revision from public.offer_versions where id = (select v from t_ids where k = 'v1')$$,
  $$values ('Quick trim, no appointment'::text, 1)$$, 'a business member reloads the edited draft');
select is((select (offer->>'title') from public.preview_structured_offer((select v from t_ids where k = 'v1'))), 'Nail trim',
  'the preview reads the draft');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.offer_versions where offer_id = (select v from t_ids where k = 'o')), 0,
  'another business cannot read the draft');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')), 0, 'a draft is not public');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'o'))$$, '23514', null, 'a draft cannot be claimed');

-- Publish: the public read shows exactly the published terms.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v1'), 1);
select is((select version_status from public.publish_structured_offer((select v from t_ids where k = 'v1'), 2)), 'published', 'the draft is published');
set local role anon;
select results_eq($$select offer_id, version_number, title, summary, terms, open_ended, business_name, standard_benefit->>'percent_bps'
                    from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')$$,
  $$select v, 1, 'Nail trim'::text, 'Quick trim, no appointment'::text, 'One per visit.'::text, true, 'CB11 Lifecycle Shop'::text, '1000'::text
    from t_ids where k = 'o'$$, 'the public list shows the published terms');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'c1', claim_id from public.claim_structured_offer((select v from t_ids where k = 'o'), '30000000-0000-0000-0000-000000000001');
select isnt((select v from t_ids where k = 'c1'), null, 'a Guardian claims the live offer');

-- Pause: hidden and not claimable; the business still reads it.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select offer_status from public.set_structured_offer_status((select v from t_ids where k = 'o'), 'pause', 'Short staffed')$$,
  $$values ('suspended'::text)$$, 'the owner pauses the offer');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')), 0, 'a paused offer is not public');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'o'))$$, '23514', null, 'a paused offer cannot be claimed');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select results_eq($$select o.status::text, v.status from public.offers o join public.offer_versions v on v.id = o.current_version_id
                    where o.id = (select v from t_ids where k = 'o')$$,
  $$values ('suspended'::text, 'paused'::text)$$, 'the business reads the paused offer; its live version reads paused');
select ok((select details->>'reason' = 'Short staffed' from public.structured_offer_change_events((select v from t_ids where k = 'o'))
           where action = 'structured_offer.pause'), 'the pause and its reason are in the change history');

-- Revision while paused: the draft stays private; publishing it makes the offer live again.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'v2', offer_version_id from public.start_structured_offer_revision((select v from t_ids where k = 'o'));
select lives_ok($$select public.save_structured_offer_draft((select v from t_ids where k = 'v2'), 0, '{"title":"Nail trim and file"}')$$,
  'a paused offer takes a revision');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')), 0,
  'the revision draft does not make the paused offer public');
set local role authenticated;
select public.acknowledge_structured_offer_terms((select v from t_ids where k = 'v2'), 1);
select is((select version_status from public.publish_structured_offer((select v from t_ids where k = 'v2'), 2)), 'published', 'the revision is published');
set local role anon;
select results_eq($$select version_number, title from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')$$,
  $$values (2, 'Nail trim and file'::text)$$, 'publishing a revision of a paused offer makes it live again, showing only the new version');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select offer_title from public.offer_claim_details((select v from t_ids where k = 'c1'))), 'Nail trim',
  'the earlier claim still reads as claimed (version 1)');

-- End: final, hidden, not claimable; claims stay readable.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select offer_status from public.set_structured_offer_status((select v from t_ids where k = 'o'), 'end')$$,
  $$values ('expired'::text)$$, 'the owner ends the offer');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers('2cb11000-0000-4000-8000-000000000001')), 0, 'an ended offer is not public');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.claim_structured_offer((select v from t_ids where k = 'o'))$$, '23514', null, 'an ended offer cannot be claimed');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.offer_claim_details((select v from t_ids where k = 'c1'))), 1,
  'the Guardian still reads their claim after the offer ends');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select results_eq($$select version_number, status from public.structured_offer_history((select v from t_ids where k = 'o'))$$,
  $$values (2, 'expired'::text), (1, 'archived'::text)$$, 'the business reads every version after the offer ends');

-------------------------------------------------------------------------------
-- Partner profile: save, publish, edit, unpublish
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select publication_status from public.save_partner_profile('2cb11000-0000-4000-8000-000000000001', jsonb_build_object(
    'public_description', 'Nail trims for dogs and cats.', 'business_model', 'physical', 'public_service_area', 'Oakland County',
    'organization', jsonb_build_object('website_url', 'https://cb11.example', 'public_phone', '248-555-0100'),
    'categories', (select jsonb_agg(id) from public.partner_categories where code = 'grooming'),
    'social_links', jsonb_build_array(jsonb_build_object('platform', 'instagram', 'url', 'https://instagram.com/cb11')),
    'hours', jsonb_build_array(jsonb_build_object('day_of_week', 2, 'opens_at', '10:00', 'closes_at', '18:00', 'is_closed', false))))$$,
  $$values ('draft'::text)$$, 'the owner saves a profile draft');
select is((select public_description from public.organization_partner_profiles where organization_id = '2cb11000-0000-4000-8000-000000000001'),
  'Nail trims for dogs and cats.', 'the owner reloads the saved draft (managers only; plain members read published profiles)');
set local role anon;
select is(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000001'), null, 'a draft profile is not public');
select is((select count(*)::integer from public.public_partner_directory() where organization_id = '2cb11000-0000-4000-8000-000000000001'), 0,
  'a draft profile is not in the directory');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select publication_status from public.save_partner_profile('2cb11000-0000-4000-8000-000000000001', '{}',
    (select updated_at from public.organization_partner_profiles where organization_id = '2cb11000-0000-4000-8000-000000000001'), 'publish')$$,
  $$values ('published'::text)$$, 'the owner publishes the profile');
-- The city is public once the owner confirms the address (sa1_shop_addresses covers before).
select * from public.save_business_address('2cb11000-0000-4000-8000-000000000001', '1 Main St', 'Royal Oak', 'MI', '48067');
set local role anon;
select results_eq($$select d->>'business_name', d->>'description', d->>'website_url', d->>'public_phone', d->>'service_area',
                           d->'social_links'->0->>'url', (d->'hours'->0->>'day')::integer, d->'locations'->0->>'city'
                    from public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000001') d$$,
  $$values ('CB11 Lifecycle Shop'::text, 'Nail trims for dogs and cats.'::text, 'https://cb11.example'::text, '248-555-0100'::text,
            'Oakland County'::text, 'https://instagram.com/cb11'::text, 2, 'Royal Oak'::text)$$,
  'the business page shows exactly what was saved');
select results_eq($$select business_name, city, business_model from public.public_partner_directory(p_category => 'Grooming', p_city => 'royal oak')
                    where organization_id = '2cb11000-0000-4000-8000-000000000001'$$,
  $$values ('CB11 Lifecycle Shop'::text, 'Royal Oak'::text, 'physical'::text)$$, 'the directory lists it under its category and city');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq($$select publication_status from public.save_partner_profile('2cb11000-0000-4000-8000-000000000001',
    '{"public_description":"Nail trims and paw care."}',
    (select updated_at from public.organization_partner_profiles where organization_id = '2cb11000-0000-4000-8000-000000000001'))$$,
  $$values ('published'::text)$$, 'editing a published profile keeps it published');
set local role anon;
select is(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000001')->>'description', 'Nail trims and paw care.',
  'the business page shows the edit at once');

set local role authenticated;
select results_eq($$select publication_status from public.save_partner_profile('2cb11000-0000-4000-8000-000000000001', '{}',
    (select updated_at from public.organization_partner_profiles where organization_id = '2cb11000-0000-4000-8000-000000000001'), 'unpublish')$$,
  $$values ('unpublished'::text)$$, 'the owner unpublishes the profile');
set local role anon;
select ok(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000001') is null
          and not exists(select 1 from public.public_partner_directory() where organization_id = '2cb11000-0000-4000-8000-000000000001'),
  'an unpublished profile leaves the business page and the directory');

-------------------------------------------------------------------------------
-- Moderation: a suspended business leaves every public read (defect fixed by
-- 20261208160000; offers already hid it, profile reads did not).
-------------------------------------------------------------------------------
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2cb11000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'CB11 Moderated Shop', 'active', false);
insert into public.organization_partner_profiles(organization_id, public_description, business_model, publication_status) values
  ('2cb11000-0000-4000-8000-000000000002', 'Moderation probe.', 'online', 'published');
set local role anon;
select ok(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000002') is not null
          and exists(select 1 from public.public_partner_profile('2cb11000-0000-4000-8000-000000000002'))
          and exists(select 1 from public.public_partner_directory() where organization_id = '2cb11000-0000-4000-8000-000000000002'),
  'an active business with a published profile is public');
set local role postgres;
update public.organizations set status = 'suspended' where id = '2cb11000-0000-4000-8000-000000000002';
set local role anon;
select ok(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000002') is null
          and not exists(select 1 from public.public_partner_profile('2cb11000-0000-4000-8000-000000000002'))
          and not exists(select 1 from public.public_partner_directory() where organization_id = '2cb11000-0000-4000-8000-000000000002'),
  'a suspended business leaves the business page, the profile read and the directory');
set local role postgres;
update public.organizations set status = 'draft' where id = '2cb11000-0000-4000-8000-000000000002';
set local role anon;
select ok(public.public_partner_profile_details('2cb11000-0000-4000-8000-000000000002') is null,
  'a draft organization is not public until it is active (BA-1)');

select * from finish();
rollback;

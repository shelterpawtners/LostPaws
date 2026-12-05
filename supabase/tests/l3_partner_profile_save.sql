-- L3 experimental candidate (#253): LC-11 atomic partner profile save.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L3 Profile Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('3b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000001', 'publisher', 'active'),
  ('3b000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000002', 'member', 'active');
insert into public.organization_locations(organization_id, location_type, city, state_province, is_primary, created_by)
  values ('3b000000-0000-4000-8000-000000000011', 'physical', 'Ann Arbor', 'MI', true, '10000000-0000-0000-0000-000000000006');
insert into public.partner_categories(id, code, label, sort_order, is_active) values
  ('3c000000-0000-4000-8000-000000000001', 'l3_retired_category', 'L3 Retired category', 990, false);
create temporary table l3_cat on commit drop as
  select code, id from public.partner_categories where code in ('grooming','walking','boarding');
grant select on l3_cat to authenticated;

select ok(not has_function_privilege('anon', 'public.save_partner_profile(uuid,jsonb,timestamptz,text)', 'EXECUTE'),
  'anon cannot call the profile save');

-- Owner: first full save in one call
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq(
  $$select publication_status from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object(
      'public_description', 'Self-service dog wash and grooming.', 'public_about', 'Family run.', 'business_model', 'physical',
      'species_served', jsonb_build_array('dog', ' cat ', ''),
      'organization', jsonb_build_object('website_url', 'https://example.org', 'public_email', 'hello@example.invalid'),
      'contacts', jsonb_build_object('primary_contact_name', 'Pat Owner', 'primary_contact_email', 'pat@example.invalid'),
      'categories', (select jsonb_agg(id) from l3_cat where code in ('grooming','walking')),
      'social_links', jsonb_build_array(jsonb_build_object('platform', 'instagram', 'url', 'https://instagram.com/l3')),
      'hours', jsonb_build_array(jsonb_build_object('day_of_week', 1, 'opens_at', '09:00', 'closes_at', '17:00', 'is_closed', false),
                                 jsonb_build_object('day_of_week', 0, 'is_closed', true))))$$,
  $$values ('draft'::text)$$, 'an owner saves profile, contact fields, contacts, categories, links and hours together');
select is((select public_description || '|' || array_to_string(species_served, ',') from public.organization_partner_profiles
  where organization_id = '3b000000-0000-4000-8000-000000000011'), 'Self-service dog wash and grooming.|dog,cat',
  'copy fields are stored (species trimmed, blanks dropped)');
select is((select website_url || '|' || public_email from public.organizations where id = '3b000000-0000-4000-8000-000000000011'),
  'https://example.org|hello@example.invalid', 'organization contact fields are stored');
select is((select primary_contact_name from public.organization_private_contacts where organization_id = '3b000000-0000-4000-8000-000000000011'),
  'Pat Owner', 'private contacts are stored');
select is((select count(*)::integer from public.organization_categories where organization_id = '3b000000-0000-4000-8000-000000000011'), 2,
  'categories are stored');
select is((select count(*)::integer from public.organization_social_links where organization_id = '3b000000-0000-4000-8000-000000000011')
        + (select count(*)::integer from public.organization_business_hours where organization_id = '3b000000-0000-4000-8000-000000000011'), 3,
  'social links and hours are stored');

-- Concurrency: the revision the caller read is required and checked
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_about":"No revision"}')$$,
  '22023', null, 'saving an existing profile without its revision is refused');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_about":"Stale"}', '2000-01-01T00:00:00Z')$$,
  '40001', null, 'a stale revision is refused');

-- Category set replacement keeps unchanged rows
set local role postgres;
update public.organization_categories set is_primary = true
  where organization_id = '3b000000-0000-4000-8000-000000000011' and category_id = (select id from l3_cat where code = 'grooming');
create temporary table l3_before on commit drop as
  select category_id, assigned_at from public.organization_categories where organization_id = '3b000000-0000-4000-8000-000000000011';
grant select on l3_before to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select lives_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011',
  jsonb_build_object('categories', (select jsonb_agg(id) from l3_cat where code in ('grooming','boarding'))),
  (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'))$$,
  'an owner replaces the category set with the current revision');
select results_eq(
  $$select c.code::text, oc.is_primary from public.organization_categories oc join l3_cat c on c.id = oc.category_id
    where oc.organization_id = '3b000000-0000-4000-8000-000000000011' order by 1$$,
  $$values ('boarding'::text, false), ('grooming', true)$$,
  'removed categories are deleted, added ones inserted, unchanged ones keep their primary flag');
select ok((select oc.assigned_at = b.assigned_at from public.organization_categories oc join l3_before b on b.category_id = oc.category_id
  where oc.organization_id = '3b000000-0000-4000-8000-000000000011' and oc.category_id = (select id from l3_cat where code = 'grooming')),
  'an unchanged assignment is not deleted and re-inserted');

-- Rollback on any failure: nothing from a failed call is kept
create temporary table l3_snapshot on commit drop as
  select (select public_about from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011') about,
         (select count(*) from public.organization_categories where organization_id = '3b000000-0000-4000-8000-000000000011') cats,
         (select count(*) from public.organization_social_links where organization_id = '3b000000-0000-4000-8000-000000000011') links,
         (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011') rev;
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object(
    'public_about', 'Should roll back', 'categories', '[]'::jsonb,
    'social_links', jsonb_build_array(jsonb_build_object('platform', 'facebook', 'url', 'https://facebook.com/l3'),
                                      jsonb_build_object('platform', 'tiktok', 'url', 'not-a-url'))),
  (select rev from l3_snapshot))$$,
  '23514', null, 'an invalid last social link fails the whole save');
select ok((select p.public_about = s.about and
    (select count(*) from public.organization_categories where organization_id = '3b000000-0000-4000-8000-000000000011') = s.cats and
    (select count(*) from public.organization_social_links where organization_id = '3b000000-0000-4000-8000-000000000011') = s.links and
    p.updated_at = s.rev
  from public.organization_partner_profiles p, l3_snapshot s where p.organization_id = '3b000000-0000-4000-8000-000000000011'),
  'the failed save changed nothing: copy, categories, links and revision are intact');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object(
    'public_about', 'Should roll back', 'categories', jsonb_build_array('3c000000-0000-4000-8000-0000000000ff')), (select rev from l3_snapshot))$$,
  '22023', 'Unknown or retired category', 'an unknown category fails the save');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object(
    'categories', jsonb_build_array('3c000000-0000-4000-8000-000000000001')), (select rev from l3_snapshot))$$,
  '22023', 'Unknown or retired category', 'a retired category cannot be newly added');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object(
    'categories', jsonb_build_array('not-a-uuid')), (select rev from l3_snapshot))$$,
  '22023', null, 'a malformed category id fails the save');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011',
    '{"publication_status":"published"}', (select rev from l3_snapshot))$$,
  '22023', null, 'publication status is never accepted as a profile field');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011',
    '{"organization":{"is_demo":true}}', (select rev from l3_snapshot))$$,
  '22023', null, 'only allowlisted organization fields are accepted');
select is((select public_about from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'),
  (select about from l3_snapshot), 'none of the refused saves changed the profile');

-- Role boundaries: publisher copy only; member and other tenants refused
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq(
  $$select publication_status from public.save_partner_profile('3b000000-0000-4000-8000-000000000011',
      '{"public_about":"Publisher copy edit","social_links":[{"platform":"youtube","url":"https://youtube.com/l3"}]}',
      (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'))$$,
  $$values ('draft'::text)$$, 'a publisher can save copy, links and hours');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"contacts":{"primary_contact_name":"Publisher"}}',
    (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'))$$,
  '42501', null, 'a publisher cannot change private contacts');
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', jsonb_build_object('public_about', 'x',
    'categories', '[]'::jsonb), (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'))$$,
  '42501', null, 'a publisher cannot change categories, and nothing in the call is written');
select is((select public_about from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'),
  'Publisher copy edit', 'the refused publisher call wrote nothing');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_about":"Member"}', now())$$,
  '42501', null, 'a member cannot save the profile');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_about":"Other tenant"}', now())$$,
  '42501', 'Organization not found or not authorized', 'another organization''s owner cannot save it');

-- Publication through the existing validation
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select results_eq(
  $$select publication_status from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_service_area":"Washtenaw County"}',
      (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'), 'publish')$$,
  $$values ('published'::text)$$, 'a complete profile is published in the same transaction');
select results_eq(
  $$select publication_status from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{}',
      (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'), 'unpublish')$$,
  $$values ('unpublished'::text)$$, 'the owner can unpublish');
set local role postgres;
update public.organization_partner_profiles set public_description = null where organization_id = '3b000000-0000-4000-8000-000000000011';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{"public_about":"Incomplete"}',
    (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'), 'publish')$$,
  '23514', null, 'an incomplete profile is not published');
select is((select public_about || '|' || publication_status from public.organization_partner_profiles
  where organization_id = '3b000000-0000-4000-8000-000000000011'), 'Publisher copy edit|unpublished',
  'the failed publish rolled back its copy edit too');

-- Moderation is preserved
set local role postgres;
update public.organization_partner_profiles set publication_status = 'suspended', publication_reason = 'Under review'
  where organization_id = '3b000000-0000-4000-8000-000000000011';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select * from public.save_partner_profile('3b000000-0000-4000-8000-000000000011', '{}',
    (select updated_at from public.organization_partner_profiles where organization_id = '3b000000-0000-4000-8000-000000000011'), 'publish')$$,
  '42501', null, 'a suspended profile cannot be republished through the save');

set local role postgres;
select is((select count(*)::integer from private.audit_events
  where action = 'partner_profile.save' and target_id = '3b000000-0000-4000-8000-000000000011'), 5,
  'every successful save is audited once; failed saves leave no audit row');

select * from finish();
rollback;

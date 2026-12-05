-- publish_partner_profile retired for clients (20261205191000, #253).
-- Publication still works through save_partner_profile with the same rules.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3f000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Retire Profile Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3f000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active');

select ok(not has_function_privilege('authenticated', 'public.publish_partner_profile(uuid)', 'EXECUTE'), 'signed-in clients cannot call the retired RPC');
select ok(not has_function_privilege('anon', 'public.publish_partner_profile(uuid)', 'EXECUTE'), 'anonymous callers cannot call the retired RPC');
select ok(has_function_privilege('authenticated', 'public.save_partner_profile(uuid,jsonb,timestamptz,text)', 'EXECUTE'), 'the profile save stays callable');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select public.publish_partner_profile('3f000000-0000-4000-8000-000000000011')$$,
  '42501', null, 'even the owner cannot call the retired RPC');
select throws_ok($$select * from public.save_partner_profile('3f000000-0000-4000-8000-000000000011',
    '{"public_description":"Dog wash","business_model":"online"}', null, 'publish')$$,
  '23514', 'Complete the public description, a contact path, and a location or service area before publishing',
  'the publication requirements still apply through the profile save');
select results_eq($$select publication_status from public.save_partner_profile('3f000000-0000-4000-8000-000000000011',
    jsonb_build_object('public_description', 'Dog wash', 'business_model', 'online',
                       'organization', jsonb_build_object('website_url', 'https://retire.example.org')), null, 'publish')$$,
  $$values ('published'::text)$$, 'a complete profile publishes through the profile save');
set local role postgres;
select is((select publication_status from public.organization_partner_profiles where organization_id = '3f000000-0000-4000-8000-000000000011'),
  'published', 'the profile is published');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'publish_partner_profile' and obj_description(p.oid, 'pg_proc') like 'Retired for clients%'), 1,
  'the function is marked retired');

select * from finish();
rollback;

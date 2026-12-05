-- publish_partner_profile removed (20261205191000 client access, 20261205192000 the function; #253, #355 CLAUDE-6).
-- Publication still works through save_partner_profile with the same rules.
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3f000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'Retire Profile Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3f000000-0000-4000-8000-000000000011', '10000000-0000-0000-0000-000000000006', 'owner', 'active');

select ok(to_regprocedure('public.publish_partner_profile(uuid)') is null, 'the public RPC no longer exists');
select ok(to_regprocedure('private.publish_partner_profile(uuid)') is not null, 'the publication rule lives in a private helper');
select ok(not has_function_privilege('authenticated', 'private.publish_partner_profile(uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'private.publish_partner_profile(uuid)', 'EXECUTE'), 'clients cannot call the private helper');
select ok(has_function_privilege('authenticated', 'public.save_partner_profile(uuid,jsonb,timestamptz,text)', 'EXECUTE'), 'the profile save stays callable');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$select public.publish_partner_profile('3f000000-0000-4000-8000-000000000011')$$,
  '42883', null, 'calling the old RPC fails: it is gone');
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
  where n.nspname = 'public' and p.prosrc ilike '%publish_partner_profile%' and p.proname <> 'save_partner_profile'), 0,
  'nothing else in public calls the old name');
select ok((select prosrc from pg_proc where oid = 'public.save_partner_profile(uuid,jsonb,timestamptz,text)'::regprocedure) like '%private.publish_partner_profile%',
  'the profile save uses the private rule');

select * from finish();
rollback;

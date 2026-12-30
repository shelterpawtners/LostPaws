-- L3 experimental candidate (#253): organization column integrity (scoped LC-0).
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('3b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L3 Synthetic Live Biz', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('3b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  ('3b000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'administrator', 'active');

-- Owner: protected columns are platform-owned
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
select throws_ok($$update public.organizations set is_demo = true where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot change demo state');
select throws_ok($$update public.organizations set status = 'suspended' where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot change organization status');
select throws_ok($$update public.organizations set verified_at = now() where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot mark the organization verified');
select throws_ok($$update public.organizations set organization_type = 'shelter' where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot change the organization kind');
select throws_ok($$update public.organizations set organization_type_code = 'sponsor' where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot change the organization type code');
select throws_ok($$update public.organizations set created_by = '10000000-0000-0000-0000-000000000007' where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an owner cannot rewrite creation provenance');
select lives_ok($$update public.organizations set public_name = 'L3 Renamed', website_url = 'https://example.org',
  public_email = 'shop@example.invalid', public_phone = '555-0100', logo_path = '3b000000-0000-4000-8000-000000000001/logo.png'
  where id = '3b000000-0000-4000-8000-000000000001'$$,
  'an owner can still edit name, contact fields and logo (existing editor paths)');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', true);
select throws_ok($$update public.organizations set is_demo = true where id = '3b000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'an administrator cannot change demo state either');

-- Inserts are unchanged: shelter onboarding and partner self-serve creation still work
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select lives_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'shelter', 'shelter', 'L3 Shelter Applicant', 'submitted')$$,
  'a submitted shelter can still be created directly (existing onboarding)');
select lives_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'L3 Self-serve Partner', 'draft')$$,
  'a partner organization can still be created, starting as a draft as create_partner_organization does (BA-1)');
set local role postgres;
insert into public.organization_memberships(organization_id, user_id, role, status)
  select id, '10000000-0000-0000-0000-000000000001', 'owner', 'active' from public.organizations where public_name = 'L3 Self-serve Partner';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$update public.organizations set is_demo = true, status = 'suspended' where public_name = 'L3 Self-serve Partner'$$,
  '42501', null, 'but its owner cannot change its status or demo state afterwards');

-- Platform admin, service and definer paths stay open
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$update public.organizations set verified_at = now(), organization_type_code = 'pet_business'
  where id = '3b000000-0000-4000-8000-000000000001'$$,
  'a platform admin can verify an organization directly');
set local role service_role;
select lives_ok($$update public.organizations set is_demo = true where id = '3b000000-0000-4000-8000-000000000001'$$,
  'service-side processing is not constrained by the client guard');
set local role postgres;
select ok((select is_demo and status = 'active' and verified_at is not null from public.organizations
  where id = '3b000000-0000-4000-8000-000000000001'), 'platform and service changes were applied');

-- Anonymous writes are still refused by grants and RLS, not by the guard
set local role anon;
select throws_ok($$insert into public.organizations(created_by, organization_type, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'shelter', 'L3 Anon Org', 'draft')$$,
  '42501', null, 'anon cannot create organizations');

set local role postgres;
select ok(not has_function_privilege('authenticated', 'private.l3_guard_organization_columns()', 'EXECUTE'),
  'the guard function is not callable by clients');

select * from finish();
rollback;

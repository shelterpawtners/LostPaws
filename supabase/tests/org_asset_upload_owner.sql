begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- A business created through onboarding gets an 'owner' membership.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
insert into public.organization_onboarding_drafts(created_by,partner_kind,form_data)
  values('10000000-0000-0000-0000-000000000006','petbiz','{"name":"Logo Upload Partner"}');
select set_config(
  'test.org_id',
  public.create_partner_organization(
    'petbiz',
    '{"name":"Logo Upload Partner"}'::jsonb,
    (select id from public.organization_onboarding_drafts where created_by='10000000-0000-0000-0000-000000000006')
  )::text,
  true
);

select lives_ok(
  $$insert into storage.objects(bucket_id,name)
    values('organization-assets', current_setting('test.org_id') || '/logo-owner.png')$$,
  'a new business owner can upload to their own business folder'
);
select throws_ok(
  $$insert into storage.objects(bucket_id,name)
    values('organization-assets','20000000-0000-0000-0000-000000000001/logo-intruder.png')$$,
  '42501', null,
  'an owner cannot upload to another business folder'
);

reset role;
insert into public.organization_memberships(organization_id,user_id,role)
  values(current_setting('test.org_id')::uuid,'10000000-0000-0000-0000-000000000003','member');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select throws_ok(
  $$insert into storage.objects(bucket_id,name)
    values('organization-assets', current_setting('test.org_id') || '/logo-member.png')$$,
  '42501', null,
  'a plain member still cannot upload'
);

set local role anon;
select throws_ok(
  $$insert into storage.objects(bucket_id,name)
    values('organization-assets', current_setting('test.org_id') || '/logo-anon.png')$$,
  '42501', null,
  'anonymous callers cannot upload'
);

select * from finish();
rollback;

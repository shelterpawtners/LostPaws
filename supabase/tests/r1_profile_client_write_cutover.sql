-- R1 profile cutover (20261205170000): save_partner_profile is the only client
-- writer of the five business profile tables. Reads stay; service_role keeps its
-- access. Synthetic changes only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

select ok(not has_table_privilege('authenticated', t, 'INSERT, UPDATE, DELETE, TRUNCATE'),
  'authenticated cannot write ' || t)
from unnest(array['public.organization_partner_profiles', 'public.organization_private_contacts',
  'public.organization_categories', 'public.organization_social_links',
  'public.organization_business_hours']) t;

select ok(bool_and(not has_table_privilege('anon', t, 'INSERT, UPDATE, DELETE, TRUNCATE')),
  'anon cannot write any of the five profile tables')
from unnest(array['public.organization_partner_profiles', 'public.organization_private_contacts',
  'public.organization_categories', 'public.organization_social_links',
  'public.organization_business_hours']) t;

select ok(has_table_privilege('anon', 'public.organization_partner_profiles', 'SELECT')
      and has_table_privilege('authenticated', 'public.organization_social_links', 'SELECT')
      and has_table_privilege('service_role', 'public.organization_business_hours', 'INSERT'),
  'reads and server-side writes are unchanged');

-- Demo PetBiz A is owned by user ...003 and has no profile yet in the seed.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
select throws_ok(
  $$insert into public.organization_social_links(organization_id, platform, url)
    values ('20000000-0000-0000-0000-000000000001', 'instagram', 'https://instagram.com/direct')$$,
  '42501', 'permission denied for table organization_social_links',
  'a direct client write is refused even for the owner');
select lives_ok(
  $$select * from public.save_partner_profile('20000000-0000-0000-0000-000000000001',
    '{"public_description":"R1 cutover check","social_links":[{"platform":"instagram","url":"https://instagram.com/r1"}]}', null)$$,
  'the owner still saves the profile through save_partner_profile');
select is(
  (select count(*)::int from public.organization_social_links
   where organization_id = '20000000-0000-0000-0000-000000000001' and url = 'https://instagram.com/r1'),
  1, 'the RPC wrote the section the client is no longer allowed to write directly');

select * from finish();
rollback;

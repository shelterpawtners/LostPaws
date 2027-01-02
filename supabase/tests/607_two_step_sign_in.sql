-- #607: staff access follows the two-step sign-in. Synthetic data; rolled back.
-- Personas (seed): platform admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.be(p text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', '10000000-0000-0000-0000-0000000000' || p,
    'role', 'authenticated', 'aal', p_aal)::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table t(k text primary key, v uuid);
insert into t values ('shop', gen_random_uuid());
grant select on t to authenticated;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
select v, '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'TS Shop', 'active', false from t;
insert into public.organization_memberships(organization_id, user_id, role, status)
select v, '10000000-0000-0000-0000-000000000006', 'owner', 'active' from t on conflict do nothing;

set local role authenticated;
select pg_temp.be('05', 'aal1');
select ok(private.is_platform_admin(), 'without an authenticator an administrator works as before');
select pg_temp.be('06', 'aal1');
select ok(private.can_manage_org((select v from t)), 'and so does a business owner');

reset role;
insert into auth.mfa_factors(id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000005', 'a', 'totp', 'unverified', now(), now(), 'x'),
  (gen_random_uuid(), '10000000-0000-0000-0000-000000000006', 'a', 'totp', 'unverified', now(), now(), 'x');
set local role authenticated;
select pg_temp.be('05', 'aal1');
select ok(private.is_platform_admin(), 'an authenticator that was never finished changes nothing');

reset role;
update auth.mfa_factors set status = 'verified'
where user_id in ('10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006');
set local role authenticated;
select ok(not private.is_platform_admin(), 'with one, a session without the code is not an administrator');
select throws_ok('select * from public.platform_members()', '42501', null, 'the member list is refused');
select throws_ok('select * from public.platform_support_cases()', '42501', null, 'and the support cases');
select throws_ok($$select * from public.monthly_redemption_report(current_date, true)$$, '42501', null, 'and the all-shops report');
select pg_temp.be('05', 'aal2');
select ok(private.is_platform_admin(), 'after the code it is');
select lives_ok('select * from public.platform_members()', 'and the member list opens');

select pg_temp.be('06', 'aal1');
select ok(not private.can_manage_org((select v from t)), 'the owner cannot manage the shop without the code');
select ok(not private.is_org_member((select v from t), array['owner']), 'nor count as its member');
select is((select count(*)::int from public.monthly_redemption_report(current_date)), 0, 'nor read its month');
select throws_ok(format('select * from public.accept_business_terms(%L, ''1'', true)', (select v from t)), '42501', null, 'nor accept terms');
select pg_temp.be('06', 'aal2');
select ok(private.can_manage_org((select v from t)), 'after the code the owner can');
select ok(private.is_org_member((select v from t), array['owner']), 'and is a member');
select is((select count(*)::int from public.monthly_redemption_report(current_date) where organization_id = (select v from t)), 1, 'and reads its month');

select * from finish();
rollback;

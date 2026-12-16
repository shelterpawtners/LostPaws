-- #252 P3: shelter registration is one transaction under the caller's RLS.
-- Synthetic data only; rolled back. Actor: 10..01 a Guardian.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select ok(not has_function_privilege('anon', 'public.register_shelter_organization(text,text,text,text,text,text)', 'execute'),
  'anon cannot register an organization');
select is((select prosecdef from pg_proc where oid = 'public.register_shelter_organization(text,text,text,text,text,text)'::regprocedure),
  false, 'the function runs as the caller, so RLS still applies');

create temp table t_org(id uuid);
grant all on t_org to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_org select organization_id
  from public.register_shelter_organization('  R252 Oak Rescue  ', 'rescue', 'hi@r252.example', '', 'https://r252.example', null);

select is((select public_name || '/' || status::text || '/' || organization_type_code from public.organizations where id = (select id from t_org)),
  'R252 Oak Rescue/submitted/rescue', 'the organization is saved as submitted with a trimmed name');
select is((select role::text from public.organization_memberships
           where organization_id = (select id from t_org) and user_id = '10000000-0000-0000-0000-000000000001'),
  'owner', 'the caller becomes its owner in the same call');
select is((select public_phone from public.organizations where id = (select id from t_org)), null,
  'blank optional fields are stored as empty');
select throws_ok($$select * from public.register_shelter_organization('X', 'pet_business')$$,
  '22023', 'Choose shelter or rescue.', 'only shelters and rescues register here');
select throws_ok($$select * from public.register_shelter_organization('   ', 'shelter')$$,
  '22023', 'Enter the public name of your shelter or rescue.', 'a name is required');

-- Atomic: when the membership insert is refused, the organization is not kept.
reset role;
create function pg_temp.r252_fail_membership() returns trigger language plpgsql as $f$
begin raise exception 'r252 forced membership failure'; end $f$;
create trigger r252_fail_membership before insert on public.organization_memberships
  for each row execute function pg_temp.r252_fail_membership();
set local role authenticated;
select throws_ok($$select * from public.register_shelter_organization('R252 Half Rescue', 'shelter')$$,
  'P0001', 'r252 forced membership failure', 'a failed membership insert fails the whole registration');
reset role;
drop trigger r252_fail_membership on public.organization_memberships;
select is((select count(*)::int from public.organizations where public_name = 'R252 Half Rescue'), 0,
  'no organization is left behind without an owner');

select * from finish();
rollback;

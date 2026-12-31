-- #607: declining an adoption with the shelter's sign-up code.
-- Synthetic, non-demo data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

set local role postgres;

-- These adoptions have their paperwork; 607_adoption_paperwork_and_confirmation.sql tests that rule.
create function pg_temp.with_paperwork() returns trigger language plpgsql security definer as $$
begin
  new.paperwork_path := 'shelter/' || new.shelter_organization_id || '/' || new.id || '/' || gen_random_uuid() || '.pdf';
  new.paperwork_uploaded_at := clock_timestamp();
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', new.paperwork_path);
  return new;
end $$;
create trigger t_with_paperwork before insert on private.adoption_activations
  for each row execute function pg_temp.with_paperwork();
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('c7d00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'Decline Humane Society', 'active', false),
  ('c7d00000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'Decline Other Rescue', 'active', false);
-- OT-1: acting as a shelter needs a platform-verified shelter.
update public.organizations set verified_at = now() where id in ('c7d00000-0000-4000-8000-000000000001', 'c7d00000-0000-4000-8000-000000000002');
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('c7d00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('c7d00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('c7d00000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active');

create temp table t_ids(k text primary key, v uuid);
create temp table t_txt(k text primary key, v text);
grant all on t_ids, t_txt to authenticated, anon, service_role;

create function pg_temp.id(p_k text) returns uuid language sql as $$ select v from t_ids where k = p_k $$;
create function pg_temp.txt(p_k text) returns text language sql as $$ select v from t_txt where k = p_k $$;
create function pg_temp.payload(p_adoption text, p_chip text default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('source_adoption_id', p_adoption, 'source_animal_id', 'AN-' || p_adoption,
    'adopter_email', 'adopter-decline@example.invalid', 'adopter_name', 'Pat Adopter', 'pet_name', 'Pepper',
    'species', 'Dog', 'breed', 'Terrier mix', 'sex', 'female', 'approximate_birth_date', '2023-05-01',
    'microchip_number', p_chip, 'adoption_date', to_char(current_date - 1, 'YYYY-MM-DD'),
    'consent_basis', 'adopter_requested')) $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

reset role;
select ok(not has_function_privilege('anon', 'public.decline_adoption_signup_code(text)', 'EXECUTE')
      and has_function_privilege('authenticated', 'public.decline_adoption_signup_code(text)', 'EXECUTE'), 'signed-in people only');

set local role authenticated;
select pg_temp.as_user('04');
insert into t_ids select 'a', activation_id from public.record_adoption_activation('c7d00000-0000-4000-8000-000000000001', pg_temp.payload('DC-0001'));
insert into t_txt select 'old', signup_code from public.issue_adoption_signup_code(pg_temp.id('a'));
insert into t_txt select 'new', signup_code from public.issue_adoption_signup_code(pg_temp.id('a'));
set constraints all immediate;

select pg_temp.as_user('01');
select is((select result from public.decline_adoption_signup_code('nope')), 'unavailable', 'a mistyped code');
select is((select result from public.decline_adoption_signup_code('ZZZZZZZZZZ')), 'unavailable', 'an unknown code');
select is((select result from public.decline_adoption_signup_code(pg_temp.txt('old'))), 'unavailable', 'a replaced code');
select is((select availability from public.preview_adoption_signup_code(pg_temp.txt('new'))), 'open', 'and the current code still works');

select is((select result from public.decline_adoption_signup_code(lower(left(pg_temp.txt('new'), 5) || '-' || right(pg_temp.txt('new'), 5)))), 'declined', 'the adopter declines');
select is((select availability from public.preview_adoption_signup_code(pg_temp.txt('new'))), 'closed', 'the code stops working');
select is((select result from public.accept_adoption_signup_code(pg_temp.txt('new'))), 'unavailable', 'it cannot be accepted afterwards');
select is((select result from public.decline_adoption_signup_code(pg_temp.txt('new'))), 'unavailable', 'or declined twice');

select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.decline_adoption_signup_code('ZZZZZZZZZZ')$$, '42501', 'Authentication required', 'no account, no answer');

reset role;
select ok((select status = 'declined' and responded_by = '10000000-0000-0000-0000-000000000001' and resulting_pet_id is null
           from private.adoption_activations where id = pg_temp.id('a')), 'the shelter''s record says declined, by whom, and no pet was made');
select is((select count(*)::integer from private.secure_tokens where target_id = pg_temp.id('a') and used_at is null and revoked_at is null), 0, 'no link or code is left open');

set local role authenticated;
select pg_temp.as_user('04');
select is((select status from public.list_adopted_out_pets('c7d00000-0000-4000-8000-000000000001') where activation_id = pg_temp.id('a')), 'declined', 'the shelter sees it');

select * from finish();
rollback;

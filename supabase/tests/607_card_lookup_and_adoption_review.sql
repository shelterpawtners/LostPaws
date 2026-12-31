-- #607: card lookup limits, and which adoptions wait for platform review.
-- Synthetic data only; everything is rolled back. Personas as in 607_s1_shelter_pets.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Humane Society', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'S1 Other Rescue', 'active', now(), false),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'S1 Unverified Shelter', 'active', null, false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5a100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('5a100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000004', 'owner', 'active');
create temp table t_pet(k text primary key, id uuid, pet_id uuid, code text);
create temp table t_act(k text primary key, id uuid);
create temp table t_tok(k text primary key, delivery uuid, lease uuid, token text, email text);
grant all on t_pet, t_act, t_tok to authenticated, anon, service_role;
create function pg_temp.sp(p_k text) returns uuid language sql as $$ select id from t_pet where k = p_k $$;
create function pg_temp.act(p_k text) returns uuid language sql as $$ select id from t_act where k = p_k $$;
create function pg_temp.tok(p_k text) returns text language sql as $$ select token from t_tok where k = p_k $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.add(p_k text, p_pet jsonb) returns boolean language plpgsql as $$
begin
  insert into t_pet select p_k, r.shelter_pet_id, r.pet_id, r.certificate_code
  from public.add_shelter_pet('5a100000-0000-4000-8000-000000000001', p_pet) r;
  return true;
end $$;
create function pg_temp.guardian(p_email text default 'adopter-s1@example.invalid') returns jsonb language sql as $$
  select jsonb_build_object('adopter_name', 'Pat Adopter', 'adopter_email', p_email,
    'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested') $$;
create function pg_temp.name(p_k text) returns text language plpgsql as $$
declare r record;
begin
  select * into r from public.name_shelter_pet_guardian(pg_temp.sp(p_k), pg_temp.guardian());
  insert into t_act values (p_k, r.activation_id) on conflict (k) do update set id = excluded.id;
  return r.status || '/' || r.changed;
end $$;
create function pg_temp.accept(p_k text) returns text language sql as $$
  select result || coalesce('/' || conflict_reason, '') from public.accept_adoption_signup_code(pg_temp.tok(p_k)) $$;
create function pg_temp.from_ip(p_ip text, p_edge text default null) returns void language sql as $$
  select set_config('request.headers', jsonb_strip_nulls(jsonb_build_object('x-forwarded-for', p_ip, 'cf-connecting-ip', p_edge))::text, true) $$;
create function pg_temp.wrong_codes(p_n integer) returns integer language sql as $$
  select count(*)::integer from generate_series(1, p_n) g, lateral public.verify_pawsport_certificate('SC-2222-2222' || repeat(' ', g)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 1. Adoptions that wait for review ---------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select ok(pg_temp.add('a', '{"pet_name":"Asha","species":"dog"}') and pg_temp.name('a') = 'staged/true', 'the shelter names a Guardian');
insert into t_tok(k, token) select 'a', signup_code from public.issue_adoption_signup_code(pg_temp.act('a'));
select ok(pg_temp.add('b', '{"pet_name":"Bo","species":"cat"}') and pg_temp.name('b') = 'staged/true', 'and another');
insert into t_tok(k, token) select 'b', signup_code from public.issue_adoption_signup_code(pg_temp.act('b'));
select ok(pg_temp.add('c', '{"pet_name":"Cy","species":"cat"}') and pg_temp.name('c') = 'staged/true', 'and a third');
insert into t_tok(k, token) select 'c', signup_code from public.issue_adoption_signup_code(pg_temp.act('c'));
select is(pg_temp.accept('a'), 'conflict/recorder_is_invitee', 'the person who recorded it goes to review, as before');
select pg_temp.as_user('07');
select is(pg_temp.accept('b'), 'conflict/shelter_member', 'so does another member of that shelter');
reset role;
select is((select count(*)::integer from public.pet_adoption_records r join t_pet t on t.pet_id = r.pet_id where r.record_status = 'verified'), 0,
  'neither is a verified adoption');
update public.organization_memberships set status = 'revoked'
where organization_id = '5a100000-0000-4000-8000-000000000001' and user_id = '10000000-0000-0000-0000-000000000007';
set local role authenticated;
select pg_temp.as_user('07');
select is(pg_temp.accept('c'), 'conflict/shelter_member', 'and a member who is no longer active');
select pg_temp.as_user('04');
select ok(pg_temp.add('d', '{"pet_name":"Dot","species":"dog"}') and pg_temp.name('d') = 'staged/true', 'a fourth pet');
insert into t_tok(k, token) select 'd', signup_code from public.issue_adoption_signup_code(pg_temp.act('d'));
select pg_temp.as_user('03');
select is(pg_temp.accept('d'), 'accepted', 'a member of a different shelter accepts as anyone does');

-- 2. Card lookups ------------------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true);
select pg_temp.from_ip('203.0.113.1', '192.0.2.10');
select is(pg_temp.wrong_codes(10), 10, 'ten wrong codes from one address');
select pg_temp.from_ip('203.0.113.2', '192.0.2.10');
select throws_ok($$select pg_temp.wrong_codes(1)$$, 'P0001', null, 'the edge address decides who the caller is');
select throws_ok($$select * from public.public_sheltercard((select code from t_pet where k = 'd'))$$, 'P0001', null, 'and that caller waits, valid card or not');
select pg_temp.from_ip('203.0.113.2');
select is(pg_temp.wrong_codes(1), 1, 'without an edge address the forwarded one is used');
reset role;
insert into private.audit_events(action, target_type, outcome, context)
select 'pawsport.verify_rejected', 'pawsport_certificate', 'rejected', jsonb_build_object('caller', 'other-' || g) from generate_series(1, 1000) g;
set local role anon;
select pg_temp.from_ip('203.0.113.3', '192.0.2.11');
select is((select status from public.public_sheltercard((select code from t_pet where k = 'd'))), 'certified', 'many wrong codes elsewhere do not stop a valid card');
select is((select status from public.public_sheltercard((select pet_id::text from t_pet where k = 'd'))), 'certified', 'nor a valid pet link');
select is((select certified from public.verify_pawsport_certificate((select code from t_pet where k = 'd'))), true, 'nor the certificate check');
select throws_ok($$select pg_temp.wrong_codes(1)$$, 'P0001', null, 'wrong codes stay limited in total');

select * from finish();
rollback;

-- OT-1: new shelters and rescues start unverified, and only the platform makes
-- them live. Synthetic data only; rolled back.
-- Personas (seed): Guardian A 10..01, shelter admin 10..04, platform admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create temp table t_org(k text primary key, id uuid);
grant all on t_org to authenticated;

-- Guardian A, a signed-in non-admin -----------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'shelter', 'shelter', 'OT1 Fake Shelter', 'active')$$,
  '42501', null, 'a signed-in person cannot create a shelter that is already active');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'rescue', 'rescue', 'OT1 Fake Rescue', 'active')$$,
  '42501', null, 'or a rescue that is already active');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status, is_demo)
  values ('10000000-0000-0000-0000-000000000001', 'shelter', 'shelter', 'OT1 Demo Shelter', 'submitted', true)$$,
  '42501', null, 'or a shelter marked as demo data');
select throws_ok($$insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'pet_business', 'shelter', 'OT1 Mixed Kind', 'active')$$,
  '42501', null, 'a mismatched kind does not slip an active shelter through');

with x as (insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
    values ('10000000-0000-0000-0000-000000000001', 'shelter', 'shelter', 'OT1 Real Shelter', 'submitted') returning id)
insert into t_org select 'submitted', id from x;
select is((select count(*)::int from t_org where k = 'submitted'), 1, 'a submitted shelter can still be registered');

with x as (insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
    values ('10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'OT1 Pet Shop', 'draft') returning id)
insert into t_org select 'partner', id from x;
select is((select count(*)::int from t_org where k = 'partner'), 1, 'a partner can still register itself (BA-1: as a draft)');

select throws_ok($$select * from public.list_shelter_registrations()$$,
  '42501', 'Only the platform can review shelter registrations.', 'a non-admin cannot read the review queue');
select throws_ok(format('select * from public.review_shelter_registration(%L, %L)', (select id from t_org where k = 'submitted'), 'approve'),
  '42501', 'Only the platform can review shelter registrations.', 'a non-admin cannot approve a shelter');

-- Platform admin -------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select ok(exists(select 1 from public.list_shelter_registrations() where organization_id = (select id from t_org where k = 'submitted')),
  'the submitted shelter is in the review queue');
select ok(not exists(select 1 from public.list_shelter_registrations() where organization_id = (select id from t_org where k = 'partner')),
  'partners are not in the shelter queue');
select throws_ok(format('select * from public.review_shelter_registration(%L, %L)', (select id from t_org where k = 'partner'), 'approve'),
  '22023', 'Only shelters and rescues are reviewed here.', 'the review only handles shelters and rescues');

select is((select status || '/' || (verified_at is not null)::text
           from public.review_shelter_registration((select id from t_org where k = 'submitted'), 'approve')),
  'active/true', 'approval makes the shelter active and verified together');
select throws_ok(format('select * from public.review_shelter_registration(%L, %L)', (select id from t_org where k = 'submitted'), 'reject'),
  'P0001', 'This registration is already active.', 'a decided registration cannot be reviewed again');

reset role;
select is((select count(*)::int from private.audit_events
           where action = 'organization.shelter_review' and target_id = (select id from t_org where k = 'submitted')
             and actor_id = '10000000-0000-0000-0000-000000000005' and outcome = 'active'),
  1, 'the approval is audited with the admin as actor');

with x as (insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000001', 'rescue', 'rescue', 'OT1 Rejected Rescue', 'submitted') returning id)
insert into t_org select 'to_reject', id from x;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select is((select status || '/' || (verified_at is null)::text
           from public.review_shelter_registration((select id from t_org where k = 'to_reject'), 'reject')),
  'rejected/true', 'rejection leaves the rescue unverified');

-- Acting as a shelter needs platform verification ----------------------------
reset role;
with x as (insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values ('10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'OT1 Legacy Active Shelter', 'active') returning id)
insert into t_org select 'unverified', id from x;
insert into public.organization_memberships(organization_id, user_id, role, status)
  select id, '10000000-0000-0000-0000-000000000004', 'owner', 'active' from t_org where k in ('unverified', 'submitted');
insert into public.organization_memberships(organization_id, user_id, role, status)
  select id, '10000000-0000-0000-0000-000000000001', 'owner', 'active' from t_org where k = 'to_reject';
select ok(not private.cl07_is_shelter_member((select id from t_org where k = 'unverified'), '10000000-0000-0000-0000-000000000004'),
  'an active but unverified shelter cannot record adoptions or issue codes');
select ok(private.cl07_is_shelter_member((select id from t_org where k = 'submitted'), '10000000-0000-0000-0000-000000000004'),
  'a platform-approved shelter can');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok(format('update public.organizations set status = %L where id = %L', 'active', (select id from t_org where k = 'to_reject')),
  '42501', null, 'its owner cannot make a rejected rescue active again');

select * from finish();
rollback;

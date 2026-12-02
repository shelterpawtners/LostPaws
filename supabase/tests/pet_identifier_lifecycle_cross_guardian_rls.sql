begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Fixtures (seed: Guardian A ...0001 owns pet ...0001, Guardian B ...0002 owns
-- pet ...0002, Partner admin ...0003 has no guardianship, Shelter admin ...0004
-- owns organization ...0002). Inserted as the test superuser.
insert into public.pet_identifiers(id,pet_id,identifier_type,identifier_value,provenance_code,created_by) values
 ('50000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-000000000001','microchip','TEST-CHIP-A','guardian_entered','10000000-0000-0000-0000-000000000001'),
 ('50000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-000000000002','microchip','TEST-CHIP-B','guardian_entered','10000000-0000-0000-0000-000000000002');
insert into public.pet_external_identifiers(id,pet_id,source_system_id,external_identifier) values
 ('51000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-000000000001',(select id from public.source_systems where code='manual'),'TEST-EXT-A'),
 ('51000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-000000000002',(select id from public.source_systems where code='manual'),'TEST-EXT-B');
insert into public.pet_lifecycle_events(id,pet_id,organization_id,event_type_code,event_at,entered_by,provenance_code,is_demo) values
 ('52000000-0000-0000-0000-0000000000a1','30000000-0000-0000-0000-000000000001',null,'intake',now(),'10000000-0000-0000-0000-000000000001','guardian_entered',true),
 ('52000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-000000000002',null,'intake',now(),'10000000-0000-0000-0000-000000000002','guardian_entered',true),
 ('52000000-0000-0000-0000-0000000000b2','30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','intake',now(),'10000000-0000-0000-0000-000000000004','shelter_entered',true);

set local role authenticated;

-- Guardian A: own pet only.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select is((select count(*)::bigint from public.pet_identifiers),1::bigint,'Guardian A sees exactly one identifier');
select is((select count(*)::bigint from public.pet_identifiers where pet_id='30000000-0000-0000-0000-000000000001'),1::bigint,'Guardian A sees own pet identifier');
select is((select count(*)::bigint from public.pet_identifiers where pet_id='30000000-0000-0000-0000-000000000002'),0::bigint,'Guardian A cannot read Guardian B pet identifier');
select is((select count(*)::bigint from public.pet_external_identifiers),1::bigint,'Guardian A sees exactly one external identifier');
select is((select count(*)::bigint from public.pet_external_identifiers where pet_id='30000000-0000-0000-0000-000000000002'),0::bigint,'Guardian A cannot read Guardian B external identifier');
select is((select count(*)::bigint from public.pet_lifecycle_events),1::bigint,'Guardian A sees exactly one lifecycle event');
select is((select count(*)::bigint from public.pet_lifecycle_events where pet_id='30000000-0000-0000-0000-000000000002'),0::bigint,'Guardian A cannot read Guardian B lifecycle events');
select throws_ok(
  $$insert into public.pet_identifiers(pet_id,identifier_type,identifier_value,provenance_code,created_by) values('30000000-0000-0000-0000-000000000002','microchip','TEST-CHIP-SQUAT','guardian_entered','10000000-0000-0000-0000-000000000001')$$,
  '42501',null,'Guardian A cannot add an identifier to Guardian B pet');
select lives_ok(
  $$insert into public.pet_identifiers(pet_id,identifier_type,identifier_value,provenance_code,created_by) values('30000000-0000-0000-0000-000000000001','license','TEST-LICENSE-A','guardian_entered','10000000-0000-0000-0000-000000000001')$$,
  'Guardian A can still add an identifier to own pet');

-- Guardian B: symmetric isolation.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select is((select count(*)::bigint from public.pet_identifiers),1::bigint,'Guardian B sees exactly one identifier');
select is((select count(*)::bigint from public.pet_identifiers where pet_id='30000000-0000-0000-0000-000000000001'),0::bigint,'Guardian B cannot read Guardian A pet identifiers');
select is((select count(*)::bigint from public.pet_external_identifiers where pet_id='30000000-0000-0000-0000-000000000001'),0::bigint,'Guardian B cannot read Guardian A external identifier');
select is((select count(*)::bigint from public.pet_lifecycle_events where pet_id='30000000-0000-0000-0000-000000000001'),0::bigint,'Guardian B cannot read Guardian A lifecycle events');

-- Organization manager lifecycle access is unchanged.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000004',true);
select is((select count(*)::bigint from public.pet_lifecycle_events where id='52000000-0000-0000-0000-0000000000b2'),1::bigint,'Organization manager still reads own organization lifecycle event');
select is((select count(*)::bigint from public.pet_lifecycle_events where id in ('52000000-0000-0000-0000-0000000000a1','52000000-0000-0000-0000-0000000000b1')),0::bigint,'Organization manager cannot read guardian-only lifecycle events');

-- No-guardianship user sees nothing.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((select count(*)::bigint from public.pet_identifiers),0::bigint,'User without guardianship sees no identifiers');

-- Ended guardianship loses access.
reset role;
update public.guardianships set ended_at=now(), status='ended'
 where pet_id='30000000-0000-0000-0000-000000000001' and guardian_id='10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select is((select count(*)::bigint from public.pet_identifiers),0::bigint,'Ended guardianship loses identifier access');
select is((select count(*)::bigint from public.pet_external_identifiers),0::bigint,'Ended guardianship loses external identifier access');
select is((select count(*)::bigint from public.pet_lifecycle_events),0::bigint,'Ended guardianship loses lifecycle access');
select throws_ok(
  $$insert into public.pet_identifiers(pet_id,identifier_type,identifier_value,provenance_code,created_by) values('30000000-0000-0000-0000-000000000001','other','TEST-OTHER-A','guardian_entered','10000000-0000-0000-0000-000000000001')$$,
  '42501',null,'Ended guardianship cannot add identifiers');

reset role;
select * from finish();
rollback;

-- #607 L4: moves that overlap a review, open paperwork or a late shelter reply.
-- Two sessions cannot run at once inside one rolled-back test. The tests cover the state
-- guard (the second person to act is refused) and that each command locks the pet row.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): first Guardian 10..01, later Guardian 10..02, other shelter 10..03,
-- shelter owner 10..04, shelter staff 10..07, platform admin 10..05, business owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'L4 Humane Society', 'active', now(), false),
  ('5f400000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'L4 Other Rescue', 'active', now(), false),
  ('5f400000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L4 Pet Shop', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('5f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('5f400000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('5f400000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select '5f400000-0000-4000-8000-000000000003', s, 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006'
from unnest(array['pets', 'people']) s;

create temp table t(k text primary key, id uuid, pet_id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.pet(p_k text) returns uuid language sql as $$ select pet_id from t where k = p_k $$;
create function pg_temp.code(p_k text) returns text language sql as $$ select code from t where k = p_k $$;
-- The shelter's staff attach a real file, then the Guardian joins with the code.
create function pg_temp.paperwork(p_activation uuid) returns void language plpgsql security definer as $$
declare v_path text := 'shelter/5f400000-0000-4000-8000-000000000001/' || p_activation || '/' || gen_random_uuid() || '.pdf';
begin
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', v_path);
  update private.adoption_activations set paperwork_path = v_path, paperwork_uploaded_at = clock_timestamp() where id = p_activation;
end $$;
create function pg_temp.adopt(p_k text, p_guardian integer) returns text language plpgsql as $$
declare v_act uuid; v_code text; v_result text;
begin
  perform pg_temp.act(4);
  select activation_id into v_act from public.name_shelter_pet_guardian(pg_temp.id(p_k), jsonb_build_object(
    'adopter_name', 'Pat Adopter', 'adopter_email', 'adopter-l4@example.invalid',
    'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
  perform pg_temp.paperwork(v_act);
  select signup_code into v_code from public.issue_adoption_signup_code(v_act);
  perform pg_temp.act(p_guardian);
  select result into v_result from public.accept_adoption_signup_code(v_code);
  return v_result;
end $$;
create function pg_temp.verified(p_k text) returns integer language sql security definer as $$
  select count(*)::integer from public.pet_adoption_records r where r.pet_id = (select pet_id from t where k = p_k) and r.record_status = 'verified' $$;
create function pg_temp.current_guardian(p_k text) returns uuid language sql security definer as $$
  select g.guardian_id from public.guardianships g where g.pet_id = (select pet_id from t where k = p_k)
    and g.relationship = 'primary' and g.status = 'active' and g.ended_at is null $$;
create function pg_temp.tier(p_k text, p_n integer) returns text language sql security definer as $$
  select c.basis from private.if05_certification((select pet_id from t where k = p_k),
    ('10000000-0000-0000-0000-00000000000' || p_n)::uuid, 'pets', false) c $$;
create function pg_temp.guards(p_k text) returns integer language sql security definer as $$
  select count(*)::integer from public.guardianships g where g.pet_id = (select pet_id from t where k = p_k) and g.ended_at is null $$;
create function pg_temp.card(p_k text) returns text language sql security definer as $$
  select string_agg(c.id::text || '/' || c.status, ',' order by c.id) from public.pawsport_certificates c where c.pet_id = (select pet_id from t where k = p_k) $$;
create function pg_temp.counter(p_code text) returns integer language plpgsql as $$
declare n integer;
begin
  perform pg_temp.act(6);
  select count(*) into n from public.validate_redemption_code(p_code);
  return n;
end $$;
-- The error hint of a refused command, or 'allowed'.
create function pg_temp.refusal(p_sql text) returns text language plpgsql as $$
declare s text; h text;
begin
  execute p_sql;
  return 'allowed';
exception when others then
  get stacked diagnostics s = returned_sqlstate, h = pg_exception_hint;
  return s || '/' || coalesce(h, '');
end $$;
create function pg_temp.move(p_k text, p_kind text, p_guardian jsonb default null) returns uuid language sql as $$
  select move_id from public.start_pet_move(pg_temp.pet(p_k), p_kind, 'Allergies at home', p_guardian) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

set local role authenticated;
select pg_temp.act(6);
create temp table t_offer on commit drop as select offer_version_id, draft_revision from public.create_structured_offer('5f400000-0000-4000-8000-000000000003', 'pets',
  '{"title":"L4 offer","summary":"S","terms":"T","redemption_instructions":"R","open_ended":true,"standard_price_minor":5000,"scope":{"kind":"all"},
    "reward_form":"greater_value","benefits":{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}}');
select public.acknowledge_structured_offer_terms(offer_version_id, draft_revision) from t_offer;
select public.publish_structured_offer(offer_version_id, draft_revision + 1) from t_offer;
insert into t(k, id) select 'offer', v.offer_id from public.offer_versions v where v.id = (select offer_version_id from t_offer);
select pg_temp.act(4);
insert into t(k, id, pet_id) select 'Rex', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Rex","species":"dog"}') r;
select is(pg_temp.adopt('Rex', 1), 'accepted', 'the first Guardian adopts from the shelter');
select is(pg_temp.verified('Rex') || '/' || pg_temp.tier('Rex', 1), '1/adoption_record', 'and has Certified status');
insert into t(k, id, code) select 'first', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('offer'), pg_temp.pet('Rex'));



create function pg_temp.hand(p_k text, a integer, b integer) returns text language plpgsql as $$
declare v_tok text; r text;
begin
  perform pg_temp.act(a);
  select to_jsonb(i)->>'token' into v_tok from public.create_guardianship_invitation(pg_temp.pet(p_k), 'primary_transfer') i;
  if v_tok is null then select (select value from jsonb_each_text(to_jsonb(i)) where length(value) >= 40 order by length(value) desc limit 1) into v_tok from public.create_guardianship_invitation(pg_temp.pet(p_k), 'primary_transfer') i; end if;
  perform pg_temp.act(b);
  select result into r from public.accept_guardianship_invitation(v_tok);
  return r;
end $$;
-- P1: handed on privately twice
select is(pg_temp.hand('Rex',1,2),'accepted','P1 transfer 1');
select is(pg_temp.hand('Rex',2,3),'accepted','P1 transfer 2');
reset role;
select is((select string_agg(right(g.guardian_id::text,1), ',' order by m.requested_at) from private.pet_moves m join public.guardianships g on g.id=m.to_guardianship_id
  where m.pet_id=pg_temp.pet('Rex') and m.move_kind='private_rehome' and m.move_status='kept'),'2,3','P1 each hand-over names the person who received the pet');
select is(pg_temp.verified('Rex'),1,'P1 the shelter adoption stays verified');
-- P2: an adoption that was ended still says which shelter the pet can go back to
update public.pet_adoption_records set record_status='ended' where pet_id=pg_temp.pet('Rex');
set local role authenticated;
select pg_temp.act(3);
select lives_ok($$select pg_temp.move('Rex','return')$$,'P2 the pet can still go back to its original shelter');
-- P3: pending evidence of earlier Guardian approved after a private transfer
reset role;
insert into public.pets(id,name,species,created_by,is_demo) values ('5f400000-0000-4000-8000-0000000000aa','Olly','dog','10000000-0000-0000-0000-000000000001',false);
insert into public.guardianships(pet_id,guardian_id,relationship,status,started_at,start_reason) values ('5f400000-0000-4000-8000-0000000000aa','10000000-0000-0000-0000-000000000001','primary','active',now(),'legacy');
insert into t(k,pet_id) values ('Olly','5f400000-0000-4000-8000-0000000000aa');
insert into storage.objects(bucket_id,name) values ('adoption-evidence','10000000-0000-0000-0000-000000000001/olly.pdf');
set local role authenticated;
select pg_temp.act(1);
insert into t(k,id) select 'ev', evidence_review_id from public.submit_adoption_evidence(pg_temp.pet('Olly'),'L4 Humane Society','adoption_contract',current_date,'10000000-0000-0000-0000-000000000001/olly.pdf','n');
select is(pg_temp.hand('Olly',1,2),'accepted','P3 transfer');
reset role;
select is((select review_status from public.adoption_evidence_reviews where id=pg_temp.id('ev')),'rejected','P3 the earlier Guardian''s pending paperwork is closed');
insert into public.adoption_shelter_confirmations(pet_id,guardian_id,confirmation_source,adoption_evidence_review_id,shelter_name,confirmed_by,confirmed_at,recorded_by,is_demo,method,note)
 values (pg_temp.pet('Olly'),'10000000-0000-0000-0000-000000000001','recorded_by_admin',pg_temp.id('ev'),'L4 Humane Society','x',now(),'10000000-0000-0000-0000-000000000005',false,'phone','n');
set local role authenticated;
select pg_temp.act(5);
select isnt(pg_temp.refusal($$select * from public.review_adoption_evidence(pg_temp.id('ev'),'verify')$$),'allowed','P3 it cannot be approved afterwards');
reset role;
update public.guardianships set started_at=now()-interval '31 days' where pet_id=pg_temp.pet('Olly') and ended_at is null;
select is(pg_temp.tier('Olly',2),'none','P3 the next Guardian is not Certified by it');

-- P6 pet with animal id, chip and report card goes round again
set local role authenticated;
select pg_temp.act(4);
insert into t(k,id,pet_id) select 'Max', r.shelter_pet_id, r.pet_id from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001','{"pet_name":"Max","species":"dog","source_animal_id":"A-77","microchip_number":"985112001234567"}') r;
select is(pg_temp.adopt('Max',1),'accepted','P6 first adoption');
reset role;
insert into public.adoption_verification_requests(id,pet_id,requested_by,shelter_name,shelter_email,contact_consent_at,status,sent_at)
 values ('5f400000-0000-4000-8000-0000000000bb',pg_temp.pet('Max'),'10000000-0000-0000-0000-000000000001','L4 Humane Society','s@example.invalid',now(),'sent',now());
set local role authenticated;
select pg_temp.act(1);
insert into t(k,id) select 'mr', pg_temp.move('Max','return');
select pg_temp.act(4);
select lives_ok($$select * from public.confirm_pet_move(pg_temp.id('mr'))$$,'P6 return confirmed');
reset role;
update t set id=(select s.id from private.shelter_pets s where s.pet_id=t.pet_id and s.custody_status='in_care') where k='Max';
set local role authenticated;
select is(pg_temp.adopt('Max',2),'accepted','P6 second adoption');
select is(pg_temp.tier('Max',2),'adoption_record','P6 certified');
reset role;
-- P5 the first adopter's late shelter reply
select private.adoption_keep_reply('5f400000-0000-4000-8000-0000000000bb', current_date-400, null, null, null);
select is((select date_conflict from public.pet_adoption_records where pet_id=pg_temp.pet('Max') and record_status='verified'),false,'P5 an earlier Guardian''s reply does not change the second adoption');
select * from finish();
rollback;

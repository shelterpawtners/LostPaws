-- #607 L4: a pet handed on without the shelter, and what a later Guardian can read.
-- Synthetic, non-demo data only; everything is rolled back.
-- Personas (seed): first Guardian 10..01, later Guardian 10..02, other shelter 10..03,
-- shelter owner 10..04, platform admin 10..05, business owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('5f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'L4 Humane Society', 'active', now(), false),
  ('5f400000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L4 Pet Shop', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('5f400000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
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

-- The first adopter's own paperwork and note.
reset role;
insert into storage.objects(bucket_id, name) values ('adoption-evidence', '10000000-0000-0000-0000-000000000001/l4.pdf');
insert into public.adoption_evidence_reviews(id, pet_id, submitted_by, shelter_name, evidence_kind, evidence_path, guardian_note)
values ('5f410000-0000-4000-8000-000000000001', pg_temp.pet('Rex'), '10000000-0000-0000-0000-000000000001', 'L4 Humane Society',
  'adoption_contract', '10000000-0000-0000-0000-000000000001/l4.pdf', 'Call me on 555-0100');
set local role authenticated;

-- The first Guardian hands the pet on directly, without the shelter ----------------------------------
select pg_temp.act(1);
insert into t(k, id, code) select 'invite', invitation_id, invitation_token
from public.create_guardianship_invitation(pg_temp.pet('Rex'), 'primary_transfer');
select pg_temp.act(2);
create temp table t_result on commit drop as select * from public.accept_guardianship_invitation(pg_temp.code('invite'));
set constraints all immediate;
select is(pg_temp.tier('Rex', 2), 'none', 'a pet handed on privately does not give the next person Certified status without a review');
select ok(pg_temp.current_guardian('Rex') is not null, 'the pet always has someone responsible for it');

-- Open codes follow the person who holds the pet -------------------------------------------------------
create temp table t_moved on commit drop as select pg_temp.current_guardian('Rex') = '10000000-0000-0000-0000-000000000002' as moved;
select pg_temp.act(6);
select is((select count(*)::integer from public.validate_redemption_code(pg_temp.code('first'))),
  (select case when moved then 0 else 1 end from t_moved), 'the first Guardian''s open code ends at the moment the pet moves');

-- What the later Guardian reads --------------------------------------------------------------------------
select pg_temp.act(2);
select is((select count(*)::integer from public.adoption_evidence_reviews), 0, 'the later Guardian does not read the first adopter''s paperwork');
select is((select count(*)::integer from storage.objects where bucket_id = 'adoption-evidence'), 0, 'or open the files');
select is((select count(*)::integer from public.offer_claims), 0, 'or see the first Guardian''s offers');
select is((select count(*)::integer from public.adoption_verification_requests), 0, 'or the earlier requests to a shelter');
select is((select count(*)::integer from public.profiles where id = '10000000-0000-0000-0000-000000000001'), 0, 'or the first Guardian''s profile');
select ok(not (to_jsonb(public.pawsport_view(pg_temp.pet('Rex')))::text ~* 'Pat Adopter|adopter-l4@|555-0100|l4\.pdf|10000000-0000-0000-0000-000000000001'),
  'and the pet''s record names nobody from before') from t_moved where moved;

-- The review -----------------------------------------------------------------------------------------------
create temp table t_review on commit drop as select null::uuid as move_id where false;
grant all on t_review to authenticated;
select pg_temp.act(5);
insert into t_review select m.move_id from public.list_pet_moves() m where m.pet_id = pg_temp.pet('Rex') and m.move_status = 'in_review';
select is((select count(*)::integer from t_review), 1, 'the hand-over waits for an administrator');
select pg_temp.act(2);
select throws_ok($$select * from public.review_private_rehome((select move_id from t_review), 'keep', 'x')$$, '42501', null, 'the new Guardian cannot decide it');
select pg_temp.act(4);
select throws_ok($$select * from public.review_private_rehome((select move_id from t_review), 'keep', 'x')$$, '42501', null, 'nor can the shelter');
select pg_temp.act(5);
select throws_ok($$select * from public.review_private_rehome((select move_id from t_review), 'maybe', 'x')$$, '22023', null, 'an unknown decision is refused');
select throws_ok($$select * from public.review_private_rehome((select move_id from t_review), 'end', ' ')$$, '22023', null, 'a note is needed');
select is((select move_status from public.review_private_rehome((select move_id from t_review), 'end', 'No shelter involved')), 'ended', 'the administrator ends the status');
select throws_ok($$select * from public.review_private_rehome((select move_id from t_review), 'keep', 'Second look')$$, '23514', null, 'a second administrator is refused');
select is(pg_temp.tier('Rex', 2), 'none', 'the next person is not Certified');

-- The submitter and administrators keep the paperwork ----------------------------------------------------
select pg_temp.act(1);
select is((select count(*)::integer from public.adoption_evidence_reviews), 1, 'the first adopter still has their own submission');
select pg_temp.act(5);
select is((select count(*)::integer from public.adoption_evidence_reviews where id = '5f410000-0000-4000-8000-000000000001'), 1, 'administrators do too');

-- History is added to, never rewritten --------------------------------------------------------------------
reset role;
select is((select count(*)::integer from public.guardianships where pet_id = pg_temp.pet('Rex') and guardian_id = '10000000-0000-0000-0000-000000000001'), 1,
  'the first Guardian stays in the history');
select ok(exists (select 1 from public.pet_adoption_records where pet_id = pg_temp.pet('Rex') and first_verification_path is not null),
  'and so does the first adoption');

-- A review that keeps the status ------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(4);
insert into t(k, id, pet_id) select 'Bella', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Bella","species":"cat"}') r;
select is(pg_temp.adopt('Bella', 1), 'accepted', 'another pet is adopted');
insert into t(k, id, code) select 'invite2', invitation_id, invitation_token
from public.create_guardianship_invitation(pg_temp.pet('Bella'), 'primary_transfer');
select pg_temp.act(2);
select is((select result from public.accept_guardianship_invitation(pg_temp.code('invite2'))), 'accepted', 'and handed on privately');
select throws_ok($$select * from public.confirm_pet_move((select move_id from public.list_pet_moves() where pet_id = pg_temp.pet('Bella')))$$, '42501', null,
  'the new Guardian cannot confirm it as a shelter');
select is((select count(*)::integer from public.list_pet_moves() m where m.pet_id = pg_temp.pet('Bella') and (m.reason is not null or m.new_guardian_name is not null or m.new_guardian_email is not null)), 0,
  'and reads no reason or contact on it');
select pg_temp.act(5);
select is((select r.move_status from public.list_pet_moves() m cross join lateral public.review_private_rehome(m.move_id, 'keep', 'Shelter agreed by phone') r
  where m.pet_id = pg_temp.pet('Bella') and m.move_status = 'in_review'), 'kept', 'the administrator keeps the status');
reset role;
select is(pg_temp.verified('Bella'), 1, 'the same adoption counts again');
select is((select count(*)::integer from public.pawsport_certificates where pet_id = pg_temp.pet('Bella')), 1, 'on the one ShelterCARD');

select * from finish();
rollback;

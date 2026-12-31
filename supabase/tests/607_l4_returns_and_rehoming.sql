-- #607 L4: returns, rehoming through the shelter, fosters and the pet's custody history.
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
-- The paper of the adoption this person accepted. They may open that one, and no earlier one.
create function pg_temp.own_paper(p_k text, p_n integer) returns text language sql security definer as $$
  select a.paperwork_path from private.adoption_activations a where a.resulting_pet_id = (select pet_id from t where k = p_k)
    and a.status = 'accepted' and a.accepted_by = ('10000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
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
-- What one person sees and may do for a move.
create function pg_temp.move_flags(p_k text, p_shelter boolean default false) returns text language sql as $$
  select format('%s %s confirm=%s agree=%s decide=%s', move_status, coalesce(consent_state, '-'), can_confirm::text::char, can_agree::text::char, can_decide::text::char)
  from public.list_pet_moves(case when p_shelter then '5f400000-0000-4000-8000-000000000001'::uuid end) where move_id = pg_temp.id(p_k) $$;
create function pg_temp.age(p_k text, p_by interval) returns void language sql security definer as $$
  update private.pet_moves set requested_at = requested_at - p_by where id = (select id from t where k = p_k) $$;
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


-- 1. Boundary ------------------------------------------------------------------------------------------
reset role;
create temp table t_fn on commit drop as select p.oid, p.proname::text as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
where s.nspname = 'public' and p.proname in ('start_pet_move', 'shelter_start_pet_return', 'confirm_pet_move', 'close_pet_move',
  'review_private_rehome', 'list_pet_moves', 'pet_custody_history', 'start_pet_foster', 'end_pet_foster',
  'agree_pet_return', 'platform_decide_pet_return', 'shelter_pet_fosters');
select is((select count(*)::integer from t_fn), 12, 'the twelve commands exist once each');
select is((select string_agg(n, ',') from t_fn where has_function_privilege('anon', oid, 'EXECUTE')
  or not has_function_privilege('authenticated', oid, 'EXECUTE')), null, 'signed-in callers only');
select is((select string_agg(p.n, ',') from t_fn p join pg_proc f on f.oid = p.oid
  where not f.prosecdef or not coalesce(f.proconfig::text ~ 'search_path=', false)), null, 'each runs with a fixed search path');
select is((select string_agg(x || ' ' || r, ',') from unnest(array['private.pet_moves', 'private.pet_move_events', 'private.pet_foster_placements']) x,
  unnest(array['anon', 'authenticated']) r where has_table_privilege(r, x, 'SELECT,INSERT,UPDATE,DELETE')), null, 'no client reaches the tables');
select is((select string_agg(n, ',') from t_fn where n in ('start_pet_move', 'shelter_start_pet_return', 'confirm_pet_move', 'close_pet_move', 'review_private_rehome',
  'agree_pet_return', 'platform_decide_pet_return')
  and pg_get_functiondef(oid) !~* 'for (no key )?update' and pg_get_functiondef(oid) !~* 'lock'), null, 'each move command takes a lock');

-- 2. Starting a return, and who may not -------------------------------------------------------------------
insert into t(k, code) select 'card', pg_temp.card('Rex');
set local role authenticated;
select pg_temp.act(2);
select throws_ok($$select pg_temp.move('Rex', 'return')$$, '42501', null, 'an ordinary member cannot start a return');
select throws_ok($$select * from public.pet_custody_history(pg_temp.pet('Rex'))$$, '42501', null, 'or read the history');
select pg_temp.act(3);
select throws_ok($$select * from public.shelter_start_pet_return(pg_temp.id('Rex'), 'x')$$, '42501', null, 'another shelter cannot start one');
select pg_temp.act(6);
select throws_ok($$select pg_temp.move('Rex', 'return')$$, '42501', null, 'nor can a business');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select pg_temp.move('Rex', 'return')$$, '42501', null, 'nor a caller without an account');
select pg_temp.act(1);
select throws_ok($$select pg_temp.move('Rex', 'gift')$$, '22023', null, 'an unknown kind of move is refused');
select throws_ok($$select pg_temp.move('Rex', null)$$, '22023', null, 'and a missing one');
select lives_ok($$insert into t(k, id) select 'return1', pg_temp.move('Rex', 'return')$$, 'the Guardian asks to return the pet');
select is(pg_temp.current_guardian('Rex'), '10000000-0000-0000-0000-000000000001'::uuid, 'asking changes nothing yet');
select is(pg_temp.counter(pg_temp.code('first')), 1, 'the open code still works while the shelter has not received the pet');
select pg_temp.act(1);
select is(pg_temp.refusal($$select * from public.start_pet_move(pg_temp.pet('Rex'), 'rehome', 'x', '{"adopter_name":"N","adopter_email":"n@example.invalid"}')$$),
  '23514/move_open', 'only one move at a time');
select is((select result from (select pg_temp.refusal($$select * from public.confirm_pet_move(pg_temp.id('return1'))$$) result) x) like '42501%', true,
  'the Guardian cannot confirm for the shelter');
select pg_temp.act(3);
select throws_ok($$select * from public.confirm_pet_move(pg_temp.id('return1'))$$, '42501', null, 'another shelter cannot confirm');
select throws_ok($$select * from public.close_pet_move(pg_temp.id('return1'), 'x')$$, '42501', null, 'or decline');
select is((select count(*)::integer from public.list_pet_moves()), 0, 'or see it');
select throws_ok($$select * from public.list_pet_moves('5f400000-0000-4000-8000-000000000001')$$, '42501', null, 'or list the shelter''s moves');
select throws_ok($$select * from public.confirm_pet_move(gen_random_uuid())$$, '42501', null, 'an unknown move gives the same answer');

-- 3. A refused move leaves everything as it was ---------------------------------------------------------------
select pg_temp.act(7);
select is((select move_status from public.close_pet_move(pg_temp.id('return1'), 'No room this week')), 'declined', 'the shelter refuses');
select is(pg_temp.current_guardian('Rex') || '/' || pg_temp.verified('Rex'), '10000000-0000-0000-0000-000000000001/1', 'the Guardian and the status stay');
select is(pg_temp.counter(pg_temp.code('first')), 1, 'and so does the open code');
select pg_temp.act(4);
select is(pg_temp.refusal($$select * from public.confirm_pet_move(pg_temp.id('return1'))$$), '23514/not_open', 'a refused move cannot be confirmed afterwards');

-- The first Guardian's home details.
reset role;
insert into public.pet_profile_details(pet_id, city, postal_code, sitter_notes, updated_by)
values (pg_temp.pet('Rex'), 'Royal Oak', '48067', 'Key under the mat', '10000000-0000-0000-0000-000000000001')
on conflict (pet_id) do update set city = excluded.city, postal_code = excluded.postal_code, sitter_notes = excluded.sitter_notes;
set local role authenticated;

-- 4. A confirmed return ------------------------------------------------------------------------------------------
select pg_temp.act(1);
insert into t(k, id) select 'return2', pg_temp.move('Rex', 'return');
select pg_temp.act(7);
select is((select move_status from public.confirm_pet_move(pg_temp.id('return2'))), 'confirmed', 'the shelter confirms it received the pet');
set constraints all immediate;
select is(pg_temp.guards('Rex'), 0, 'nobody else has access any more');
select is(pg_temp.counter(pg_temp.code('first')), 0, 'the open code ended with the move');
select throws_ok($$select public.confirm_redemption(pg_temp.code('first'))$$, null, null, 'and cannot be used by direct call');
select pg_temp.act(4);
select is(pg_temp.refusal($$select * from public.confirm_pet_move(pg_temp.id('return2'))$$), '23514/not_open', 'a second person confirming is refused');
select pg_temp.act(1);
select is(pg_temp.refusal($$select * from public.close_pet_move(pg_temp.id('return2'), 'Changed my mind')$$) ~ '^(23514/not_open|42501/)', true, 'and the Guardian can no longer cancel');
select is((select count(*)::integer from public.pets where id = pg_temp.pet('Rex')), 0, 'the past Guardian does not read the live record');
select throws_ok($$select public.pawsport_view(pg_temp.pet('Rex'))$$, '42501', null, 'by direct call either');
select throws_ok($$select * from public.claim_structured_offer(pg_temp.id('offer'), pg_temp.pet('Rex'))$$, '42501', null, 'or claim with the card');
select throws_ok($$select pg_temp.move('Rex', 'return')$$, '42501', null, 'or start another move');
select throws_ok($$select * from public.create_guardianship_invitation(pg_temp.pet('Rex'), 'primary_transfer')$$, '42501', null, 'or hand the pet on');
-- ro09b lets the holder open their own ended code; it is dead at the counter and shows no pet.
select is((select row(c.pet_name, c.pet_photo_path)::text from public.guardian_claim_code(pg_temp.id('first')) c), '(,)', 'their old claim no longer shows the pet');
select throws_ok($$select * from public.reissue_claim_code(pg_temp.id('first'))$$, null, null, 'or a new one');
reset role;
update t set id = (select s.id from private.shelter_pets s where s.pet_id = t.pet_id and s.custody_status = 'in_care') where k = 'Rex';
select isnt(pg_temp.id('Rex'), null, 'the pet is back in the shelter''s care');
select is((select count(*)::integer from private.shelter_pets where pet_id = pg_temp.pet('Rex')), 2, 'as a new entry, with the first stay kept');
select is((select string_agg(i.bucket, ',' order by i.bucket) from private.l3_dashboard_items('5f400000-0000-4000-8000-000000000001') i
           join private.shelter_pets s on s.id = i.shelter_pet_id where s.pet_id = pg_temp.pet('Rex') and i.bucket in ('in_care', 'adopted')),
          'in_care', 'the shelter dashboard counts the pet in care, and no longer as adopted');
select is((select e.metric from private.l3_report_events('5f400000-0000-4000-8000-000000000001', current_date - 2, current_date + 2) e
           join private.shelter_pets s on s.id = e.shelter_pet_id where s.pet_id = pg_temp.pet('Rex') and e.metric = 'adoption'),
          'adoption', 'its completed adoption stays in the report');
select is(pg_temp.card('Rex'), pg_temp.code('card'), 'the same ShelterCARD, still active');

-- 5. The second adoption needs its own proof ------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(4);
create temp table t_named on commit drop as select activation_id from public.name_shelter_pet_guardian(pg_temp.id('Rex'), jsonb_build_object(
  'adopter_name', 'Sam Second', 'adopter_email', 'second-l4@example.invalid', 'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
select is(pg_temp.refusal($$select * from public.issue_adoption_signup_code((select activation_id from t_named))$$), '23514/paperwork_needed',
  'the first adoption''s paperwork does not count for the second Guardian');
select pg_temp.paperwork((select activation_id from t_named));
create temp table t_code on commit drop as select signup_code from public.issue_adoption_signup_code((select activation_id from t_named));
select pg_temp.act(2);
select is((select result || '/' || (pet_id = pg_temp.pet('Rex')) from public.accept_adoption_signup_code((select signup_code from t_code))), 'accepted/true',
  'the second Guardian adopts the same pet');
set constraints all immediate;
select is(pg_temp.current_guardian('Rex') || '/' || pg_temp.tier('Rex', 2) || '/' || pg_temp.verified('Rex'),
  '10000000-0000-0000-0000-000000000002/adoption_record/1', 'with Certified status from the new adoption');
select is(pg_temp.tier('Rex', 1), 'none', 'the first Guardian has none');
reset role;
select is(pg_temp.card('Rex'), pg_temp.code('card'), 'still the same ShelterCARD');
select is((select count(*)::integer from public.pet_adoption_records where pet_id = pg_temp.pet('Rex')), 2, 'both adoptions are on record');
select ok((select adoption_record_id from private.adoption_activations where shelter_pet_id = pg_temp.id('Rex') and status = 'accepted')
  = (select id from public.pet_adoption_records where pet_id = pg_temp.pet('Rex') and record_status = 'verified'), 'and the current one is the second');

-- 6. History, without earlier people ------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(2);
create temp table t_history on commit drop as select * from public.pet_custody_history(pg_temp.pet('Rex'));
select is((select count(*)::integer from t_history), 4, 'shelter, first Guardian, shelter again, second Guardian');
select is((select count(*)::integer || '/' || max(step_no) filter (where is_current)::text from t_history where is_current), '1/4', 'only the last step is current');
select ok(not exists (select 1 from t_history h where to_jsonb(h)::text ~* 'Pat|adopter-l4|Allergies|10000000-0000-0000-0000-000000000001'),
  'the history does not name the first adopter or repeat their reason');
select is((select count(*)::integer from public.offer_claims), 0, 'the second Guardian sees no earlier offers');
select is((select count(*)::integer from public.adoption_evidence_reviews) + (select count(*)::integer from storage.objects where bucket_id = 'adoption-evidence'
  and name is distinct from pg_temp.own_paper('Rex', 2)), 0,
  'or earlier paperwork');
select ok(not exists (select 1 from public.list_pet_moves() m where to_jsonb(m)::text ~* 'Pat Adopter|adopter-l4|Allergies|10000000-0000-0000-0000-000000000001'),
  'or the first Guardian''s return');
select ok(not exists (select 1 from public.pet_guardian_events e where to_jsonb(e)::text ~* 'Pat Adopter|adopter-l4|Allergies'), 'or its reason in the pet''s events');
select ok(not exists (select 1 from public.pet_profile_details d where to_jsonb(d)::text ~* 'Royal Oak|48067|under the mat|10000000-0000-0000-0000-000000000001'),
  'or the first Guardian''s area and home notes');
select ok(not (public.pawsport_view(pg_temp.pet('Rex'))::text ~* 'Royal Oak|48067|under the mat|Pat Adopter|10000000-0000-0000-0000-000000000001'), 'on the pet''s record either');
select is((select count(*)::integer from public.guardianships where guardian_id <> '10000000-0000-0000-0000-000000000002'), 0, 'or who the earlier Guardians were');
select is((select count(*)::integer from public.pet_guardian_events e where to_jsonb(e)::text ~ '10000000-0000-0000-0000-000000000001'), 0, 'in the pet''s events too');
select pg_temp.act(1);
select throws_ok($$select * from public.pet_custody_history(pg_temp.pet('Rex'))$$, '42501', null, 'a past Guardian does not follow the pet');
reset role;
select ok((select count(*) from private.pet_move_events) > 0, 'moves are logged');
select throws_ok($$update private.pet_move_events set move_id = move_id$$, null, null, 'the log cannot be changed');
select throws_ok($$delete from private.pet_move_events$$, null, null, 'or deleted');
set local role authenticated;

-- 7. The shelter starts a return ------------------------------------------------------------------------------------------
select pg_temp.act(4);
insert into t(k, id, pet_id) select 'Bella', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Bella","species":"cat"}') r;
select throws_ok($$select * from public.shelter_start_pet_return(pg_temp.id('Bella'), 'x')$$, '23514', null, 'a pet still at the shelter cannot be returned');
select is(pg_temp.adopt('Bella', 1), 'accepted', 'a second pet is adopted');
select pg_temp.act(4);
select lives_ok($$insert into t(k, id) select 'return3', move_id from public.shelter_start_pet_return(pg_temp.id('Bella'), 'Brought to the desk')$$, 'the shelter starts a return');
select pg_temp.act(1);
select is((select count(*)::integer from public.list_pet_moves() where move_id = pg_temp.id('return3')), 1, 'the Guardian sees it');
select pg_temp.act(4);
select is(pg_temp.refusal($$select * from public.confirm_pet_move(pg_temp.id('return3'))$$), '23514/consent_needed', 'the shelter cannot confirm it alone');
select is(pg_temp.guards('Bella'), 1, 'and the Guardian keeps access');
select is(pg_temp.move_flags('return3', true), 'requested waiting confirm=f agree=f decide=f', 'the shelter sees it waiting');
select throws_ok($$select * from public.agree_pet_return(pg_temp.id('return3'))$$, '42501', null, 'the shelter cannot agree for the Guardian');
select throws_ok($$select * from public.platform_decide_pet_return(pg_temp.id('return3'), 'approve', 'x')$$, '42501', null, 'or approve');
select pg_temp.act(2);
select throws_ok($$select * from public.agree_pet_return(pg_temp.id('return3'))$$, '42501', null, 'nor can another member agree');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.agree_pet_return(pg_temp.id('return3'))$$, '42501', null, 'or a caller without an account');
select pg_temp.act(5);
select throws_ok($$select * from public.agree_pet_return(pg_temp.id('return3'))$$, '42501', null, 'an administrator does not agree for the Guardian');
select is(pg_temp.refusal($$select * from public.platform_decide_pet_return(pg_temp.id('return3'), 'approve', 'Called twice')$$), '23514/answer_time', 'and waits while the Guardian has time to answer');
select pg_temp.act(1);
select is(pg_temp.move_flags('return3'), 'requested waiting confirm=f agree=t decide=f', 'the Guardian is asked');
select is((select changed from public.agree_pet_return(pg_temp.id('return3'))), true, 'the Guardian agrees');
select is((select changed from public.agree_pet_return(pg_temp.id('return3'))), false, 'agreeing twice changes nothing');
select is(pg_temp.guards('Bella'), 1, 'agreeing alone ends nothing');
select pg_temp.act(4);
select is(pg_temp.move_flags('return3', true), 'requested agreed confirm=t agree=f decide=f', 'the shelter can now confirm');
select is((select move_status from public.confirm_pet_move(pg_temp.id('return3'))), 'confirmed', 'and the shelter confirms it');
select is(pg_temp.guards('Bella'), 0, 'the Guardian''s access ended');
reset role;
select throws_ok($$update private.pet_moves set guardian_agreed_at = null where id = pg_temp.id('return3')$$, '23514', null, 'the recorded answer cannot change afterwards');
set local role authenticated;

-- No answer: an administrator decides, with a note.
select pg_temp.act(4);
insert into t(k, id, pet_id) select 'Coco', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Coco","species":"dog"}') r;
select is(pg_temp.adopt('Coco', 1), 'accepted', 'another pet is adopted');
select pg_temp.act(4);
insert into t(k, id) select 'quiet1', move_id from public.shelter_start_pet_return(pg_temp.id('Coco'), 'Found as a stray');
select pg_temp.age('quiet1', '6 days 23 hours');
select pg_temp.act(5);
select is(pg_temp.move_flags('quiet1'), 'requested waiting confirm=f agree=f decide=f', 'before seven days there is nothing to decide');
select pg_temp.age('quiet1', '1 hour');
select is(pg_temp.move_flags('quiet1'), 'requested waiting confirm=f agree=f decide=t', 'after seven days it waits for an administrator');
select is(pg_temp.refusal($$select * from public.platform_decide_pet_return(pg_temp.id('quiet1'), 'approve', ' ')$$), '22023/reason_needed', 'a decision needs a note');
select is(pg_temp.refusal($$select * from public.platform_decide_pet_return(pg_temp.id('quiet1'), 'maybe', 'x')$$), '22023/decision', 'and a known answer');
select is((select move_status from public.platform_decide_pet_return(pg_temp.id('quiet1'), 'refuse', 'Guardian reached by phone')), 'declined', 'an administrator can refuse');
select is(pg_temp.refusal($$select * from public.platform_decide_pet_return(pg_temp.id('quiet1'), 'approve', 'x')$$), '23514/not_open', 'a refused return stays refused');
select is(pg_temp.guards('Coco'), 1, 'and the pet stays with its Guardian');
select pg_temp.act(4);
insert into t(k, id) select 'quiet2', move_id from public.shelter_start_pet_return(pg_temp.id('Coco'), 'Found again');
select pg_temp.age('quiet2', '8 days');
select pg_temp.act(5);
select is((select move_status from public.platform_decide_pet_return(pg_temp.id('quiet2'), 'approve', 'No answer in eight days')), 'requested', 'an administrator approves');
select is(pg_temp.guards('Coco'), 1, 'approving alone ends nothing');
select is(pg_temp.refusal($$select * from public.platform_decide_pet_return(pg_temp.id('quiet2'), 'refuse', 'x')$$), '23514/not_open', 'and decides once');
select throws_ok($$select * from public.confirm_pet_move(pg_temp.id('quiet2'))$$, '42501', null, 'the shelter still has to confirm it has the pet');
select pg_temp.act(4);
select is(pg_temp.move_flags('quiet2', true), 'requested approved confirm=t agree=f decide=f', 'the shelter sees the approval');
select is((select move_status from public.confirm_pet_move(pg_temp.id('quiet2'))), 'confirmed', 'and confirms');
select is(pg_temp.guards('Coco'), 0, 'then the Guardian''s access ends');
reset role;
select is((select string_agg(action, ',' order by action) from private.audit_events
  where action in ('pet_move.guardian_agreed', 'pet_move.return_approved') and context ->> 'move_id' in (pg_temp.id('return3')::text, pg_temp.id('quiet2')::text)),
  'pet_move.guardian_agreed,pet_move.return_approved', 'both answers are in the audit history');
select is((select approval_note || '/' || (approved_by = '10000000-0000-0000-0000-000000000005') from private.pet_moves where id = pg_temp.id('quiet2')),
  'No answer in eight days/true', 'with the note and who approved');
set local role authenticated;
select pg_temp.act(4);

-- 8. A rehome through the shelter -------------------------------------------------------------------------------------------
insert into t(k, id, pet_id) select 'Milo', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Milo","species":"dog"}') r;
select is(pg_temp.adopt('Milo', 1), 'accepted', 'a third pet is adopted');
insert into t(k, id, code) select 'miloclaim', claim_id, redeem_code from public.claim_structured_offer(pg_temp.id('offer'), pg_temp.pet('Milo'));
select throws_ok($$select pg_temp.move('Milo', 'rehome')$$, '22023', null, 'a rehome names the new Guardian');
insert into t(k, id) select 'rehome', pg_temp.move('Milo', 'rehome', '{"adopter_name":"Sam Second","adopter_email":"second-l4@example.invalid"}');
select pg_temp.act(2);
select throws_ok($$select * from public.confirm_pet_move(pg_temp.id('rehome'), '{"consent_basis":"adopter_requested"}')$$, '42501', null, 'the new Guardian cannot confirm it');
select is(pg_temp.current_guardian('Milo'), '10000000-0000-0000-0000-000000000001'::uuid, 'and has nothing before the shelter confirms');
select pg_temp.act(4);
create temp table t_rehome on commit drop as select * from public.confirm_pet_move(pg_temp.id('rehome'),
  jsonb_build_object('adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested'));
select is((select move_status || '/' || (activation_id is not null) from t_rehome), 'confirmed/true', 'the shelter confirms and the new adoption opens');
select is(pg_temp.guards('Milo') || '/' || pg_temp.verified('Milo'), '0/0', 'the first Guardian''s access and adoption end');
select is(pg_temp.counter(pg_temp.code('miloclaim')), 0, 'with the open code');
select pg_temp.act(4);
select is(pg_temp.refusal($$select * from public.issue_adoption_signup_code((select activation_id from t_rehome))$$), '23514/paperwork_needed', 'the new adoption needs its own paperwork');
select pg_temp.paperwork((select activation_id from t_rehome));
create temp table t_code2 on commit drop as select signup_code from public.issue_adoption_signup_code((select activation_id from t_rehome));
select pg_temp.act(2);
select is((select result || '/' || (pet_id = pg_temp.pet('Milo')) from public.accept_adoption_signup_code((select signup_code from t_code2))), 'accepted/true', 'the new Guardian joins with the same pet');
select is(pg_temp.tier('Milo', 2), 'adoption_record', 'and is Certified through the shelter');

-- 9. Fosters ----------------------------------------------------------------------------------------------------------------
select pg_temp.act(4);
insert into t(k, id, pet_id) select 'Luna', r.shelter_pet_id, r.pet_id
from public.add_shelter_pet('5f400000-0000-4000-8000-000000000001', '{"pet_name":"Luna","species":"dog"}') r;
select pg_temp.act(3);
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', current_date, current_date + 14)$$, '42501', null, 'another shelter cannot place the pet');
select pg_temp.act(1);
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', current_date, current_date + 14)$$, '42501', null, 'nor can a member');
select pg_temp.act(4);
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', current_date, current_date - 1)$$, '22023', null, 'the end is not before the start');
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', null, current_date + 1)$$, '22023', null, 'a start date is needed');
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', current_date, null)$$, '22023', null, 'and an end date');
select lives_ok($$insert into t(k, id) select 'foster', foster_id from public.start_pet_foster(pg_temp.id('Luna'), 'Fran Foster', current_date, current_date + 14)$$, 'the shelter places the pet in foster care');
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Luna'), 'Other Foster', current_date, current_date + 14)$$, '23514', null, 'one foster at a time');
select results_eq($$select foster_id, foster_name, starts_on, ends_on, ended_on from public.shelter_pet_fosters(pg_temp.id('Luna'))$$,
  $$select pg_temp.id('foster'), 'Fran Foster'::text, current_date, current_date + 14, null::date$$, 'the shelter reads the open placement');
select pg_temp.act(7);
select is((select count(*)::integer from public.shelter_pet_fosters(pg_temp.id('Luna'))), 1, 'so does its other staff');
select pg_temp.act(3);
select throws_ok($$select * from public.shelter_pet_fosters(pg_temp.id('Luna'))$$, '42501', null, 'another shelter reads nothing');
select pg_temp.act(1);
select throws_ok($$select * from public.shelter_pet_fosters(pg_temp.id('Luna'))$$, '42501', null, 'nor does a member');
select set_config('request.jwt.claim.sub', '', true);
select throws_ok($$select * from public.shelter_pet_fosters(pg_temp.id('Luna'))$$, '42501', null, 'nor a caller without an account');
set local role anon;
select throws_ok($$select * from public.shelter_pet_fosters(pg_temp.id('Luna'))$$, '42501', null, 'nor a signed-out visitor');
set local role authenticated;
select pg_temp.act(4);
select is(pg_temp.guards('Luna') || '/' || pg_temp.verified('Luna'), '0/0', 'a foster is not a Guardian and gets no Certified status');
select ok(exists (select 1 from public.pet_custody_history(pg_temp.pet('Luna')) where holder_kind = 'foster' and is_current), 'the foster is a step in the history');
select throws_ok($$select * from public.start_pet_foster(pg_temp.id('Milo'), 'Fran Foster', current_date, current_date + 14)$$, '23514', null, 'an adopted pet cannot be fostered');
select pg_temp.act(3);
select throws_ok($$select * from public.end_pet_foster(pg_temp.id('foster'))$$, '42501', null, 'another shelter cannot end it');
select pg_temp.act(4);
select is((select changed from public.end_pet_foster(pg_temp.id('foster'))), true, 'the shelter ends it');
select is((select changed from public.end_pet_foster(pg_temp.id('foster'))), false, 'once');
select is(pg_temp.adopt('Luna', 1), 'accepted', 'and the pet can then be adopted');
select ok(not exists (select 1 from public.pet_custody_history(pg_temp.pet('Luna')) h where to_jsonb(h)::text ~* 'Fran'), 'the Guardian does not see the foster''s name');
select throws_ok($$select * from public.shelter_pet_fosters(pg_temp.id('Luna'))$$, '42501', null, 'and the pet''s Guardian cannot read the placements');

-- 10. A paused shelter cannot confirm --------------------------------------------------------------------------------------------
select pg_temp.act(1);
insert into t(k, id) select 'paused', pg_temp.move('Luna', 'return');
reset role;
update public.organizations set status = 'suspended' where id = '5f400000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.act(4);
select throws_ok($$select * from public.confirm_pet_move(pg_temp.id('paused'))$$, '42501', null, 'a paused shelter confirms nothing');
select pg_temp.act(1);
select is((select move_status from public.close_pet_move(pg_temp.id('paused'), 'Keeping Luna')), 'cancelled', 'the Guardian can still cancel');
select is(pg_temp.current_guardian('Luna'), '10000000-0000-0000-0000-000000000001'::uuid, 'and stays the Guardian');

select * from finish();
rollback;

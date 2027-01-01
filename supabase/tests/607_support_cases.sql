-- #607: support cases for every member. Synthetic data; rolled back.
-- Personas (seed): Guardian 10..01, Guardian 10..02, shelter owner 10..04, platform admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.row(p text) returns text language sql as $$
  select concat_ws('|', category, severity, status, is_open, outcome, handled_at is not null) from public.platform_support_cases(p_ticket_id => pg_temp.id(p)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into t values ('pet', gen_random_uuid()), ('shop', gen_random_uuid()), ('shelter', gen_random_uuid());
insert into public.pets(id, created_by, name, species) values (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'SC Pet', 'dog');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000001', 'primary', 'active', now(), 'onboarding'),
  (pg_temp.id('pet'), '10000000-0000-0000-0000-000000000006', 'co_guardian', 'active', now(), 'onboarding');
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'SC Shop', 'active', false),
  (pg_temp.id('shelter'), '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'SC Shelter', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'owner', 'active'),
  (pg_temp.id('shelter'), '10000000-0000-0000-0000-000000000004', 'owner', 'active');

-- Each kind of member writes in --------------------------------------------------------------
set local role authenticated;
select pg_temp.be('01');
with x as (insert into public.support_tickets(reporter_id, category, subject, description)
  values ('10000000-0000-0000-0000-000000000001', 'other', 'SC guardian', 'My card') returning id) insert into t select 'guardian', id from x;
insert into public.support_ticket_messages(ticket_id, author_id, author_kind, visibility, body)
values (pg_temp.id('guardian'), '10000000-0000-0000-0000-000000000001', 'reporter', 'reporter', 'One more thing');
select pg_temp.be('04');
with x as (insert into public.support_tickets(reporter_id, category, subject, description)
  values ('10000000-0000-0000-0000-000000000004', 'bug', 'SC shelter', 'Broken') returning id) insert into t select 'shelter-case', id from x;
select pg_temp.be('06');
with x as (insert into public.support_tickets(reporter_id, category, subject, description)
  values ('10000000-0000-0000-0000-000000000006', 'marketplace_offer', 'SC shop', 'Billing') returning id) insert into t select 'shop-case', id from x;

-- Access ------------------------------------------------------------------------------------------
reset role;
create temp table calls(name text, q text);
grant select on calls to authenticated, anon;
insert into calls values
  ('list', 'select * from public.platform_support_cases()'),
  ('own cases', 'select * from public.platform_support_cases(p_member_id => ''10000000-0000-0000-0000-000000000001'')'),
  ('history', format('select * from public.platform_support_case_history(%L)', pg_temp.id('guardian'))),
  ('update', format('select * from public.platform_update_support_case(%L, ''bug'', ''p0'', ''closed'', ''fixed'')', pg_temp.id('guardian'))),
  ('link', format('select public.platform_link_support_pet(%L, %L)', pg_temp.id('guardian'), pg_temp.id('pet'))),
  ('open', 'select public.platform_open_support_case(''10000000-0000-0000-0000-000000000001'', ''bug'', ''p3'', ''Subject'', ''Text here'')'),
  ('outcomes', 'select * from private.support_case_outcomes'),
  ('personas', 'select private.support_personas(''10000000-0000-0000-0000-000000000001'')');
set local role anon;
select throws_ok(q, '42501', null, 'anon is refused: ' || name) from calls;
set local role authenticated;
select pg_temp.be('01');
select throws_ok(q, '42501', null, 'the member who wrote in is refused: ' || name) from calls;
select pg_temp.be('04');
select throws_ok(q, '42501', null, 'shelter staff are refused: ' || name) from calls;
select pg_temp.be('06');
select throws_ok(q, '42501', null, 'a business owner is refused: ' || name) from calls;
select pg_temp.be('05');
select throws_ok(q, '42501', null, 'not even an administrator reads directly: ' || name) from calls where name in ('outcomes', 'personas');

-- The list -------------------------------------------------------------------------------------------
select results_eq($$select subject, personas, organization_names from public.platform_support_cases(p_query => 'SC S') order by subject$$,
  $$values ('SC shelter'::text, array['shelter'], array['SC Shelter']), ('SC shop', array['guardian', 'business'], array['SC Shop'])$$,
  'search works, and a person is everything they are here');
select results_eq(format('select subject, member_name, personas, status, is_open, opened_by_admin, total_count from public.platform_support_cases(p_ticket_id => %L)', pg_temp.id('guardian')),
  $$values ('SC guardian'::text, 'Guardian A'::text, array['guardian'], 'new'::text, true, false, 1::bigint)$$, 'one case');
select is((select count(*)::int from public.platform_support_cases(p_member_id => '10000000-0000-0000-0000-000000000004') where subject like 'SC %'), 1, 'one member''s cases');
select ok((select count(*) = 1 and min(total_count) >= 3 from public.platform_support_cases(p_limit => 1)), 'paged with a total');

-- Working a case -----------------------------------------------------------------------------------------
create function pg_temp.upd(p_status text, p_outcome text default null, p_note text default null, p_category text default 'card_use', p_severity text default 'p1')
returns text language sql as $$ select format('select * from public.platform_update_support_case(%L, %L, %L, %L, %L, %L)',
  pg_temp.id('guardian'), p_category, p_severity, p_status, p_outcome, p_note) $$;
select throws_ok(pg_temp.upd('x'), '22023', null, 'an unknown status is refused');
select throws_ok(pg_temp.upd('new', p_category => 'x'), '22023', null, 'an unknown type');
select throws_ok(pg_temp.upd('new', p_severity => 'p9'), '22023', null, 'an unknown urgency');
select throws_ok(pg_temp.upd('resolved'), '22023', 'Choose how the case ended', 'a handled case needs an outcome');
select throws_ok(pg_temp.upd('closed', 'x'), '22023', null, 'a known one');
select throws_ok(pg_temp.upd('new', 'fixed'), '22023', null, 'and an open case has none');
select throws_ok(format('select * from public.platform_update_support_case(%L, ''bug'', ''p1'', ''new'')', gen_random_uuid()), 'P0002', null, 'an unknown case is refused');
select is(pg_temp.row('guardian'), 'other|p3|new|t|f', 'a refused change changes nothing');
select lives_ok(pg_temp.upd('investigating', null, 'Called the shop'), 'work begins');
select is(pg_temp.row('guardian'), 'card_use|p1|investigating|t|f', 'type, urgency and status are set');
select lives_ok(pg_temp.upd('resolved', 'use_reversed'), 'it is resolved');
select is(pg_temp.row('guardian'), 'card_use|p1|resolved|f|use_reversed|t', 'with its outcome');
select lives_ok(pg_temp.upd('resolved', 'answered'), 'the outcome can be corrected');
select is(pg_temp.row('guardian'), 'card_use|p1|resolved|f|answered|t', 'and shows');
select is((select count(*)::int from public.platform_support_case_history(pg_temp.id('guardian'))), 7, 'every step is in the history');
select lives_ok(pg_temp.upd('resolved', 'answered'), 'the same change again');
select is((select count(*)::int from public.platform_support_case_history(pg_temp.id('guardian'))), 7, 'adds nothing');
select lives_ok(pg_temp.upd('waiting_on_user'), 'it is opened again');
select is(pg_temp.row('guardian'), 'card_use|p1|waiting_on_user|t|f', 'without an outcome');
select is((select string_agg(kind, ',' order by kind) from public.platform_support_case_history(pg_temp.id('guardian'))),
  'message,message,reopened,resolved,resolved,severity_changed,status_changed,triaged', 'the history keeps them all');
select results_eq(format('select author_name, from_member, is_internal, body from public.platform_support_case_history(%L) where kind = ''message'' order by body', pg_temp.id('guardian')),
  $$values ('Platform Admin'::text, false, true, 'Called the shop'::text), ('Guardian A', true, false, 'One more thing')$$, 'a note is internal');

-- What the member can still see ------------------------------------------------------------------------------
select pg_temp.be('01');
select is((select count(*)::int from public.support_ticket_messages where ticket_id = pg_temp.id('guardian')), 1, 'the member cannot read an internal note');
select is((select count(*)::int from public.support_ticket_events where ticket_id = pg_temp.id('guardian')), 0, 'or the history');
select throws_ok('select to_jsonb(s) from public.support_tickets s', '42501', null, 'or the whole case row');
select is((select strpos(concat_ws(' ', s.category, s.status, s.subject, s.description), 'answered') from public.support_tickets s where s.id = pg_temp.id('guardian')), 0, 'or the outcome');

-- Pet and opening for a member ---------------------------------------------------------------------------------
select pg_temp.be('05');
select throws_ok(format('select public.platform_link_support_pet(%L, %L)', pg_temp.id('guardian'), gen_random_uuid()), 'P0002', null, 'an unknown pet is refused');
select throws_ok(format('select public.platform_link_support_pet(%L, ''30000000-0000-0000-0000-000000000001'')', pg_temp.id('guardian')), 'P0002', null, 'and a demo pet');
select lives_ok(format('select public.platform_link_support_pet(%L, %L)', pg_temp.id('guardian'), pg_temp.id('pet')), 'a case is linked to its pet');
select is((select pet_name from public.platform_support_cases(p_ticket_id => pg_temp.id('guardian'))), 'SC Pet', 'and says so');
select is((select open_case_count from public.platform_pets(p_pet_id => pg_temp.id('pet'))), 1, 'the pet counts it');
select lives_ok(format('select public.platform_link_support_pet(%L, null)', pg_temp.id('guardian')), 'and unlinked');
select is((select open_case_count from public.platform_pets(p_pet_id => pg_temp.id('pet'))), 0, 'which the pet follows');

select throws_ok(format('select public.platform_open_support_case(%L, ''bug'', ''p3'', ''Subject'', ''Text here'')', gen_random_uuid()), 'P0002', null, 'an unknown member is refused');
select throws_ok('select public.platform_open_support_case(''10000000-0000-0000-0000-000000000002'', ''bug'', ''p3'', ''  '', ''Text here'')', '22023', null, 'a subject is needed');
select lives_ok(format('insert into t select ''opened'', public.platform_open_support_case(''10000000-0000-0000-0000-000000000001'', ''pledge_donation'', ''p2'', ''By phone'', ''Asked about a pledge'', %L)', pg_temp.id('pet')),
  'an administrator opens a case for a member');
select results_eq(format('select member_name, category, severity, status, pet_name, opened_by_admin from public.platform_support_cases(p_ticket_id => %L)', pg_temp.id('opened')),
  $$values ('Guardian A'::text, 'pledge_donation'::text, 'p2'::text, 'new'::text, 'SC Pet'::text, true)$$, 'it belongs to the member');
reset role;
select is((select count(*)::int from private.audit_events where actor_id = '10000000-0000-0000-0000-000000000005'
  and target_id in (pg_temp.id('guardian'), pg_temp.id('opened')) and action like 'support_case.%'), 7, 'each change is audited once');

select * from finish();
rollback;

-- #607: shelter dashboard and reports. Synthetic data; rolled back.
-- Personas (seed): Guardians A 10..01, B 10..02; other shelter 10..03; shelter
-- owner 10..04; platform admin 10..05; business owner 10..06; shelter staff 10..07.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('13000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'L3 Humane Society', 'active', now(), false),
  ('13000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'L3 Other Rescue', 'active', now(), false),
  ('13000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L3 Pet Shop', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('13000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('13000000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000007', 'member', 'active'),
  ('13000000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('13000000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values ('13000000-0000-4000-8000-000000000003', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');

create temp table t(k text primary key, id uuid, pet_id uuid, code text);
grant all on t to authenticated, anon;
create function pg_temp.act(p_n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-00000000000' || p_n, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.org(p_n integer default 1) returns uuid language sql as $$
  select ('13000000-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.id(p_k text) returns uuid language sql as $$ select id from t where k = p_k $$;
create function pg_temp.add(p_k text, p_org integer default 1) returns boolean language plpgsql as $$
begin
  insert into t(k, id, pet_id) select p_k, r.shelter_pet_id, r.pet_id
  from public.add_shelter_pet(pg_temp.org(p_org), jsonb_build_object('pet_name', p_k, 'species', 'dog')) r;
  return true;
end $$;
create function pg_temp.card(p_k text) returns boolean language plpgsql as $$
begin
  perform public.save_shelter_pet_report_card(pg_temp.id(p_k), '{"energy_level":"high"}');
  return true;
end $$;
create function pg_temp.certify(p_k text) returns boolean language plpgsql as $$
begin
  perform public.certify_shelter_pet(pg_temp.id(p_k), 'shelter-pet-v1');
  return true;
end $$;
create function pg_temp.name_guardian(p_k text) returns boolean language plpgsql as $$
begin
  insert into t(k, id) select 'act' || p_k, r.activation_id from public.name_shelter_pet_guardian(pg_temp.id(p_k),
    jsonb_build_object('adopter_name', 'Secret Adopter', 'adopter_email', lower(p_k) || '-private@example.invalid',
      'adoption_date', to_char(current_date, 'YYYY-MM-DD'), 'consent_basis', 'adopter_requested')) r;
  return true;
end $$;
-- Test setup only: the file rule itself is tested with the paperwork packet.
create function pg_temp.papers(p_k text) returns boolean language plpgsql security definer as $$
declare v_path text;
begin
  select 'shelter/' || a.shelter_organization_id || '/' || a.id || '/' || gen_random_uuid() || '.pdf' into v_path
  from private.adoption_activations a where a.id = pg_temp.id('act' || p_k);
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', v_path);
  update private.adoption_activations set paperwork_path = v_path, paperwork_uploaded_at = clock_timestamp()
  where id = pg_temp.id('act' || p_k);
  return true;
end $$;
create function pg_temp.invite(p_k text, p_in interval) returns boolean language plpgsql security definer as $$
begin
  perform public.issue_adoption_signup_code(pg_temp.id('act' || p_k));
  update private.adoption_activations set expires_at = now() + p_in where id = pg_temp.id('act' || p_k);
  return true;
end $$;
create function pg_temp.dates(p_k text, p_in text, p_out text default null) returns void language sql security definer as $$
  update private.shelter_pets set custody_started_at = p_in::timestamp at time zone 'America/Detroit',
    created_at = p_in::timestamp at time zone 'America/Detroit',
    custody_status = case when p_out is null then 'in_care' else 'adopted' end,
    custody_ended_at = p_out::timestamp at time zone 'America/Detroit',
    adoptable_at = case when p_out is null then adoptable_at end,
    adoptable_by = case when p_out is null then adoptable_by end
  where id = pg_temp.id(p_k) $$;
create function pg_temp.publish(p_k text) returns boolean language plpgsql as $$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer(pg_temp.org(3), 'pets',
    jsonb_build_object('title', p_k, 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'R', 'open_ended', true,
      'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'greater_value',
      'benefits', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}'::jsonb));
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  insert into t(k, id) select p_k, offer_id from public.offer_versions where id = v;
  return true;
end $$;
create function pg_temp.claim(p_k text, p_pet text) returns boolean language plpgsql as $$
begin
  insert into t(k, id, code) select p_k, r.claim_id, r.redeem_code
  from public.claim_shelter_pet_offer(pg_temp.id(p_pet), pg_temp.id('Offer')) r;
  return true;
end $$;
create function pg_temp.use(p_k text) returns boolean language plpgsql as $$
declare v_code text;
begin
  select code into v_code from t where k = p_k;
  perform public.validate_redemption_code(v_code);
  perform public.confirm_redemption(v_code);
  return true;
end $$;
-- What is behind a count.
create function pg_temp.names(p_bucket text, p_org integer default 1) returns text language sql as $$
  select coalesce(string_agg(i.pet_name, ',' order by i.pet_name collate "C"), '')
  from public.shelter_dashboard_items(pg_temp.org(p_org), p_bucket, 200, 0) i $$;
create function pg_temp.n(p_bucket text, p_org integer default 1) returns bigint language sql as $$
  select item_count from public.shelter_dashboard_counts(pg_temp.org(p_org)) where bucket = p_bucket $$;
create function pg_temp.listed(p_status text) returns text language sql as $$
  select coalesce(string_agg(l.pet_name, ',' order by l.pet_name collate "C"), '')
  from public.list_shelter_pets(pg_temp.org(1), p_status, p_limit => 200) l $$;
create function pg_temp.report(p_from date, p_to date, p_org integer default 1) returns jsonb language sql as $$
  select to_jsonb(r) from public.shelter_dashboard_report(pg_temp.org(p_org), p_from, p_to) r $$;
create function pg_temp.rows(p_from date, p_to date, p_metric text) returns text language sql as $$
  select coalesce(string_agg(r.pet_name, ',' order by r.pet_name collate "C"), '')
  from public.shelter_dashboard_report_rows(pg_temp.org(1), p_from, p_to, p_metric, 200, 0) r $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1. Boundary ----------------------------------------------------------------------------
select is((select count(*)::integer from unnest(array['shelter_dashboard_counts(uuid)', 'shelter_dashboard_items(uuid,text,integer,integer)',
    'shelter_dashboard_report(uuid,date,date)', 'shelter_dashboard_report_rows(uuid,date,date,text,integer,integer)']) f
  where has_function_privilege('anon', 'public.' || f, 'EXECUTE') or not has_function_privilege('authenticated', 'public.' || f, 'EXECUTE')),
  0, 'only signed-in callers reach the dashboard');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'shelter\_dashboard\_%'
    and (not p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))),
  0, 'security definer with a fixed search_path');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'shelter\_dashboard\_%'
    and pg_get_function_result(p.oid) ~* '(adopter|guardian|email|phone|address)'),
  0, 'no result has a column for adopter contact details');

-- 2. Fixtures -----------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act(6);
select pg_temp.publish('Offer');
select pg_temp.act(3);
select pg_temp.add('Xeno', 2), pg_temp.add('Xtra', 2);
select pg_temp.claim('cx', 'Xeno');
select pg_temp.act(4);
select pg_temp.add(k) from unnest(array['P','Q','R','S','H','I','J','K','W','D1','D2','D3','E1','E2','E3','E4']) k;
select pg_temp.card(k) from unnest(array['Q','R','S','I']) k;
select pg_temp.certify(k) from unnest(array['R','S','I']) k;
select public.set_shelter_pet_adoptable(pg_temp.id(k), true) from unnest(array['R','S']) k;
select public.update_shelter_pet(pg_temp.id('S'), '{"pet_name":"Sunny"}');
select pg_temp.claim('c1', 'R'), pg_temp.claim('c2', 'Q'), pg_temp.claim('c3', 'P');
select pg_temp.name_guardian(k) from unnest(array['H','I','J','K']) k;
select pg_temp.papers(k) from unnest(array['I','J','K']) k;
select pg_temp.invite('I', interval '7 days' - interval '1 minute');
select pg_temp.invite('J', interval '7 days' + interval '1 minute');
select pg_temp.invite('K', - interval '1 minute');
select public.withdraw_shelter_pet(pg_temp.id('W'), 'Entered twice');
select pg_temp.act(6);
select pg_temp.use('c1'), pg_temp.use('c2'), pg_temp.use('cx');
select public.reverse_redemption((select id from public.redemptions where claim_id = pg_temp.id('c2')), 'Wrong pet');
set constraints all immediate;
set local role postgres;
select pg_temp.dates(k, '2025-06-01 12:00') from unnest(array['P','Q','R','S','H','I','J','K']) k;
select pg_temp.dates('D1', '2026-02-19 12:00', '2026-03-01 12:00');
select pg_temp.dates('D2', '2026-03-11 23:30', '2026-03-31 23:30');
select pg_temp.dates('D3', '2025-06-01 12:00', '2026-04-01 00:00');
select pg_temp.dates('E1', '2026-03-01 00:00');
select pg_temp.dates('E2', '2026-03-31 23:59');
select pg_temp.dates('E3', '2026-04-01 00:00');
select pg_temp.dates('E4', '2026-02-28 23:59');
set local role authenticated;

-- 3. To do and stages, for a plain staff member -------------------------------------------
select pg_temp.act(7);
select is((select string_agg(bucket, ',' order by bucket collate "C") from public.shelter_dashboard_counts(pg_temp.org(1))),
  'adoptable,adopted,certified,certify,finish_entry,handoff_pending,handoff_waiting,in_care,invite_expiring,paperwork_missing',
  'every row and stage is counted once, with no returns yet');
select is(pg_temp.names('finish_entry'), 'E1,E2,E3,E4,K,P', 'pets to finish entering');
select is(pg_temp.names('certify'), 'Q,Sunny', 'pets to certify, including changed facts');
select is(pg_temp.names('paperwork_missing'), 'H', 'paperwork missing');
select is(pg_temp.names('handoff_waiting'), 'H,I,J', 'handoffs waiting on a Guardian');
select is(pg_temp.names('invite_expiring'), 'I', 'invitations expiring within 7 days, not later or past');
select ok((select due_at is not null from public.shelter_dashboard_items(pg_temp.org(1), 'invite_expiring')), 'with when it expires');
select is(pg_temp.names('in_care'), 'E1,E2,E3,E4,H,I,J,K,P,Q,R,Sunny', 'in care');
select is(pg_temp.names('certified'), 'I,R', 'certified on current facts');
select is(pg_temp.names('adoptable'), pg_temp.listed('adoptable'), 'adoptable agrees with the pet list');
select ok('R' = any(string_to_array(pg_temp.names('adoptable'), ',')), 'and has the adoptable pet');
select is(pg_temp.names('handoff_pending'), pg_temp.listed('waiting_for_guardian'), 'handoff pending agrees with the pet list');
select is(pg_temp.names('adopted'), 'D1,D2,D3', 'adopted');

select is((select string_agg(c.bucket, ',') from public.shelter_dashboard_counts(pg_temp.org(1)) c
  where c.item_count <> (select count(*) from public.shelter_dashboard_items(pg_temp.org(1), c.bucket, 200, 0))
     or exists (select 1 from public.shelter_dashboard_items(pg_temp.org(1), c.bucket, 200, 0) i where i.total_count <> c.item_count)),
  null, 'every count matches the list behind it');
select is((select count(*)::text || '/' || max(total_count) from public.shelter_dashboard_items(pg_temp.org(1), 'in_care', 5, 0)), '5/12', 'a page keeps the whole total');
select is((select count(*)::integer from (
    select shelter_pet_id from public.shelter_dashboard_items(pg_temp.org(1), 'in_care', 5, 0)
    union select shelter_pet_id from public.shelter_dashboard_items(pg_temp.org(1), 'in_care', 5, 5)
    union select shelter_pet_id from public.shelter_dashboard_items(pg_temp.org(1), 'in_care', 5, 10)) x),
  12, 'pages do not overlap or skip');
select throws_ok($$select * from public.shelter_dashboard_items(pg_temp.org(1), 'returned')$$, '22023', null, 'returns are not a bucket yet');
select throws_ok($$select * from public.shelter_dashboard_items(pg_temp.org(1), null)$$, '22023', null, 'a bucket is needed');

-- 4. Reports ----------------------------------------------------------------------------------
select is(pg_temp.rows('2026-03-01', '2026-03-31', 'pet_entered'), 'D2,E1,E2', 'pets entered, both days included, Michigan time');
select is(pg_temp.rows('2026-03-01', '2026-03-31', 'adoption'), 'D1,D2', 'adoptions completed');
select is(pg_temp.report('2026-03-01', '2026-03-31') ->> 'pets_entered', '3', 'the entry total');
select is(pg_temp.report('2026-03-01', '2026-03-31') ->> 'adoptions_completed', '2', 'the adoption total');
select is(round((pg_temp.report('2026-03-01', '2026-03-31') ->> 'average_days_to_adoption')::numeric, 0), 15::numeric, 'average days from entry to adoption');
select is(pg_temp.report('2024-01-01', '2024-01-31') ->> 'average_days_to_adoption', null, 'no average without adoptions');
select is(pg_temp.report('2024-01-01', '2024-01-31') ->> 'offers_used', '0', 'and no offers used then');
select is(pg_temp.report(pg_temp.today(), pg_temp.today()) ->> 'offers_used', '1',
  'used offers only: not the reversed one, the unused one or another shelter''s');
select is(pg_temp.rows(pg_temp.today(), pg_temp.today(), 'offer_used'), 'R', 'and the same use is listed');
select is((select offer_title from public.shelter_dashboard_report_rows(pg_temp.org(1), pg_temp.today(), pg_temp.today(), 'offer_used')), 'Offer', 'with the offer');
select is((select string_agg(metric || '=' || n, ',' order by metric) from (select metric, count(*) n
    from public.shelter_dashboard_report_rows(pg_temp.org(1), '2026-03-01', pg_temp.today(), null, 200, 0) group by metric) x),
  (select 'adoption=' || (r ->> 'adoptions_completed') || ',offer_used=' || (r ->> 'offers_used') || ',pet_entered=' || (r ->> 'pets_entered')
   from pg_temp.report('2026-03-01', pg_temp.today()) r), 'every report total matches its rows');
select ok((select string_agg(to_jsonb(r)::text, ' ') from public.shelter_dashboard_report_rows(pg_temp.org(1), '2025-01-01', pg_temp.today(), null, 200, 0) r)
  !~* '(secret adopter|-private@)', 'no adopter name or email in the report');
select throws_ok($$select * from public.shelter_dashboard_report(pg_temp.org(1), '2026-03-02', '2026-03-01')$$, '22023', null, 'a reversed range is refused');
select throws_ok($$select * from public.shelter_dashboard_report(pg_temp.org(1), null, '2026-03-01')$$, '22023', null, 'both dates are needed');
select throws_ok($$select * from public.shelter_dashboard_report_rows(pg_temp.org(1), '2026-03-01', '2026-03-31', 'adopters')$$, '22023', null, 'an unknown metric is refused');

-- 5. Only your own shelter ----------------------------------------------------------------------
create function pg_temp.refused(p_org integer) returns integer language plpgsql as $$
declare v_sql text; v_n integer := 0;
begin
  foreach v_sql in array array[
    format('select * from public.shelter_dashboard_counts(%L)', pg_temp.org(p_org)),
    format('select * from public.shelter_dashboard_items(%L, ''in_care'')', pg_temp.org(p_org)),
    format('select * from public.shelter_dashboard_report(%L, ''2026-03-01'', ''2026-03-31'')', pg_temp.org(p_org)),
    format('select * from public.shelter_dashboard_report_rows(%L, ''2026-03-01'', ''2026-03-31'')', pg_temp.org(p_org))]
  loop
    begin execute v_sql; exception when insufficient_privilege then v_n := v_n + 1; end;
  end loop;
  return v_n;
end $$;
grant execute on function pg_temp.refused(integer) to authenticated, anon;
select is(pg_temp.refused(2), 4, 'staff cannot read another shelter');
select pg_temp.act(3);
select is(pg_temp.refused(1), 4, 'another shelter cannot read this one');
select is(pg_temp.names('in_care', 2), 'Xeno,Xtra', 'and sees only its own pets');
select is(pg_temp.n('in_care', 2), 2::bigint, 'and its own counts');
select is(pg_temp.report(pg_temp.today(), pg_temp.today(), 2) ->> 'offers_used', '1', 'and its own offer uses');
select pg_temp.act(1);
select is(pg_temp.refused(1), 4, 'an ordinary member of the public is refused');
select pg_temp.act(6);
select is(pg_temp.refused(1), 4, 'a business is refused');
select is(pg_temp.refused(3), 4, 'also for its own organization, which is not a shelter');
select throws_ok($$select * from public.shelter_dashboard_counts(null)$$, '42501', null, 'no shelter, no data');
select pg_temp.act(5);
select is(pg_temp.n('in_care'), 12::bigint, 'a platform administrator can read a shelter');
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true);
select is(pg_temp.refused(1), 4, 'anonymous is refused');
set local role postgres;
update public.organization_memberships set status = 'revoked'
  where organization_id = pg_temp.org(1) and user_id = '10000000-0000-0000-0000-000000000007';
set local role authenticated;
select pg_temp.act(7);
select is(pg_temp.refused(1), 4, 'a revoked staff member is refused');

select * from finish();
rollback;

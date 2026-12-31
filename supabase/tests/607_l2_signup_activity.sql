-- #607 L2: sign-up totals, the list behind them, and first offer opens. Synthetic data; rolled back.
-- Personas (seed): Guardian 10..02, platform admin 10..05, shop owner 10..06.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.as_member(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', (select v::text from t where k = p), true) $$;
-- The start of the Detroit day p days before today.
create function pg_temp.day(p integer) returns timestamptz language sql as
  $$ select ((now() at time zone 'America/Detroit')::date - p)::timestamp at time zone 'America/Detroit' $$;
create function pg_temp.person(p_k text, p_at timestamptz, p_confirmed boolean default true,
                               p_name text default null, p_type text default 'guardian') returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                         raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', 'l2-' || p_k || '@example.invalid', 'x',
          case when p_confirmed then p_at end, '{"provider":"email"}',
          jsonb_build_object('full_name', coalesce(p_name, ''), 'onboarding_type', p_type), p_at, p_at);
  insert into t values (p_k, v);
end $$;
create function pg_temp.total(p_days integer, p_measure text) returns integer language sql as
  $$ select total from public.platform_signup_totals() where window_days = p_days and measure = p_measure $$;
create function pg_temp.listed(p_days integer, p_measure text) returns setof text language sql as
  $$ select t.k from public.platform_signups(p_days, p_measure, null, 100, 0) s join t on t.v = s.member_id order by 1 $$;
create function pg_temp.reasons(p_k text) returns text language sql as
  $$ select array_to_string(array(select unnest(review_reasons) order by 1), ',')
     from public.platform_signups(p_member_id => (select v from t where k = p_k)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Move every existing account far back, one a day, so only the fixtures fall in a window.
update auth.users u set created_at = now() - interval '400 days' - (x.n || ' days')::interval,
  email_confirmed_at = case when u.email_confirmed_at is not null then now() - interval '400 days' end
from (select id, row_number() over (order by id) as n from auth.users) x where x.id = u.id;

-- Window edges: today, the first and last day of 7 and of 30.
select pg_temp.person('today', pg_temp.day(0) + interval '1 second', true, 'Today Person');
select pg_temp.person('yesterday', pg_temp.day(0) - interval '1 second');
select pg_temp.person('d6', pg_temp.day(6) + interval '1 second', false);
select pg_temp.person('d7', pg_temp.day(6) - interval '1 second');
select pg_temp.person('d29', pg_temp.day(29) + interval '1 second');
select pg_temp.person('d30', pg_temp.day(29) - interval '1 second');
-- Older accounts for the flags.
select pg_temp.person('quiet', now() - interval '60 days');
select pg_temp.person('petted', now() - interval '61 days');
select pg_temp.person('passedon', now() - interval '62 days');
select pg_temp.person('unconfirmed', now() - interval '63 days', false);
select pg_temp.person('demopet', now() - interval '64 days');
select pg_temp.person('gone', pg_temp.day(0) + interval '2 seconds');
update auth.users set deleted_at = now() where id = pg_temp.id('gone');
select pg_temp.person('shelterfirst', now() - interval '90 days', true, 'Shelter First', 'shelter');
-- Five close together, and four close together.
select pg_temp.person('burst' || n, now() - interval '100 days' + (n || ' minutes')::interval) from generate_series(1, 5) n;
select pg_temp.person('four' || n, now() - interval '110 days' + (n || ' minutes')::interval) from generate_series(1, 4) n;

-- What people entered.
update public.profiles set full_name = 'Full Person' where id in (pg_temp.id('yesterday'), pg_temp.id('d6'));
insert into public.guardian_private_details(guardian_id, city) values (pg_temp.id('yesterday'), 'Royal Oak');
insert into public.guardian_private_details(guardian_id, postal_code) values (pg_temp.id('today'), '48067');

-- Pets: a real one, one that has moved on, and a sample one.
insert into t values ('pet', gen_random_uuid()), ('oldpet', gen_random_uuid()), ('samplepet', gen_random_uuid()),
  ('todaypet', gen_random_uuid()), ('shop', gen_random_uuid());
insert into public.pets(id, created_by, name, species, is_demo) values
  (pg_temp.id('pet'), pg_temp.id('petted'), 'L2 Pet', 'dog', false),
  (pg_temp.id('oldpet'), pg_temp.id('passedon'), 'L2 Old Pet', 'cat', false),
  (pg_temp.id('samplepet'), pg_temp.id('demopet'), 'L2 Sample', 'dog', true),
  (pg_temp.id('todaypet'), pg_temp.id('today'), 'L2 Today Pet', 'dog', false);
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason) values
  (pg_temp.id('pet'), pg_temp.id('petted'), 'primary', 'active', now() - interval '50 days', 'onboarding'),
  (pg_temp.id('samplepet'), pg_temp.id('demopet'), 'primary', 'active', now() - interval '50 days', 'onboarding'),
  (pg_temp.id('todaypet'), pg_temp.id('today'), 'primary', 'active', now(), 'onboarding');
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, ended_at, start_reason, end_reason)
values (pg_temp.id('oldpet'), pg_temp.id('passedon'), 'primary', 'ended', now() - interval '50 days', now() - interval '10 days',
        'onboarding', 'transferred');

-- A shop with a live offer, a second live offer and a draft.
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L2 Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status)
values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
values (pg_temp.id('shop'), 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create function pg_temp.offer(p_k text, p_publish boolean) returns void language plpgsql as $$
declare v_offer uuid; v_version uuid;
begin
  select offer_id, offer_version_id into v_offer, v_version from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', 'L2 ' || p_k, 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'R', 'open_ended', true,
      'standard_price_minor', 5000, 'scope', '{"kind":"all"}'::jsonb, 'reward_form', 'greater_value',
      'benefits', '{"standard":{"kind":"percent_off","percent_bps":1000},"certified":{"kind":"percent_off","percent_bps":2000}}'::jsonb));
  insert into t values (p_k, v_offer);
  if p_publish then
    perform public.acknowledge_structured_offer_terms(v_version, (select draft_revision from public.offer_versions where id = v_version));
    perform public.publish_structured_offer(v_version, (select draft_revision from public.offer_versions where id = v_version));
  end if;
end $$;
grant execute on function pg_temp.offer(text, boolean) to authenticated;
set local role authenticated;
select pg_temp.be('06');
select pg_temp.offer('live', true);
select pg_temp.offer('live2', true);
select pg_temp.offer('draft', false);
reset role;

-- Record shape: member, offer and time only; no address or device anywhere.
select columns_are('private', 'offer_opens', array['member_id', 'offer_id', 'opened_at', 'last_opened_at']);
select ok((select relrowsecurity from pg_class where oid = 'private.offer_opens'::regclass), 'opens have row security');
select is((select count(*)::int from information_schema.role_table_grants
  where table_schema = 'private' and table_name = 'offer_opens' and grantee in ('anon', 'authenticated', 'PUBLIC')), 0,
  'no client role has any grant on opens');
select is_empty($$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.proname in ('record_offer_open', 'platform_signup_totals', 'platform_signups', 'l2_signup_rows')
    and (p.prosrc ~* 'ip_address|user_agent|fingerprint|device|auth\.sessions|audit_log_entries'
      or pg_get_function_result(p.oid) ~* '\mip\M|ip_address|user_agent|fingerprint|device')$$,
  'no IP address or device data is read or returned');
select is_empty($$select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.proname in ('record_offer_open', 'platform_signup_totals', 'platform_signups', 'l2_signup_rows', 'l2_counts')
    and (not coalesce(p.proconfig, '{}') && array['search_path=""', 'search_path=']
      or has_function_privilege('anon', p.oid, 'execute'))$$, 'fixed search_path and nothing for anon');

-- Opening offers ------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_member('today');
select lives_ok(format('select public.record_offer_open(%L)', pg_temp.id('live')), 'a member opens an offer');
select lives_ok(format('select public.record_offer_open(%L)', pg_temp.id('live2')), 'and another');
reset role;
update private.offer_opens set opened_at = now() - interval '1 hour', last_opened_at = now() - interval '1 hour' where member_id = pg_temp.id('today');
set local role authenticated;
select lives_ok(format('select public.record_offer_open(%L)', pg_temp.id('live')), 'opening again is harmless');
select lives_ok(format('select public.record_offer_open(%L)', pg_temp.id('draft')), 'a draft is ignored');
select lives_ok(format('select public.record_offer_open(%L)', gen_random_uuid()), 'an unknown offer is ignored');
select throws_ok('select * from private.offer_opens', '42501', null, 'a member cannot read opens');
select throws_ok('delete from private.offer_opens', '42501', null, 'or delete them');
select throws_ok('select * from private.l2_signup_rows()', '42501', null, 'or call the shared definition');
reset role;
select results_eq($$select count(*)::int, count(*) filter (where opened_at = now() - interval '1 hour')::int,
    count(*) filter (where last_opened_at = now())::int from private.offer_opens$$,
  $$values (2, 2, 1)$$, 'one row an offer, with its first and latest time');
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(format('select public.record_offer_open(%L)', pg_temp.id('live')), '42501', null, 'no member, no record');

-- A claim today, a cancelled claim by an old quiet account.
select pg_temp.as_member('today');
select lives_ok(format('select * from public.claim_structured_offer(%L, %L)', pg_temp.id('live'), pg_temp.id('todaypet')), 'today claims');

-- Access ----------------------------------------------------------------------------------
reset role;
create temp table calls(name text, q text);
grant select on calls to authenticated, anon;
insert into calls values
  ('totals', 'select * from public.platform_signup_totals()'),
  ('list', 'select * from public.platform_signups()'),
  ('one member', format('select * from public.platform_signups(p_member_id => %L)', pg_temp.id('today')));
set local role anon;
select throws_ok(q, '42501', null, 'anon is refused: ' || name) from calls;
select throws_ok(format('select public.record_offer_open(%L)', pg_temp.id('live')), '42501', null, 'anon cannot record an open');
set local role authenticated;
select pg_temp.be('02');
select throws_ok(q, '42501', null, 'a Guardian is refused: ' || name) from calls;
select pg_temp.as_member('today');
select throws_ok(q, '42501', null, 'a member is refused even their own row: ' || name) from calls;
select pg_temp.be('06');
select throws_ok(q, '42501', null, 'a business owner is refused: ' || name) from calls;
select pg_temp.as_member('shelterfirst');
select throws_ok(q, '42501', null, 'a shelter sign-up is refused: ' || name) from calls;

-- Totals ------------------------------------------------------------------------------------
select pg_temp.be('05');
select is((select count(*)::int from public.platform_signup_totals()), 21, 'three windows of seven measures');
select set_eq($$select * from pg_temp.listed(1, 'signups')$$, array['today'], 'today: since Detroit midnight, without deleted accounts');
select set_eq($$select * from pg_temp.listed(7, 'signups')$$, array['today', 'yesterday', 'd6'], '7 days include today');
select set_eq($$select * from pg_temp.listed(30, 'signups')$$, array['today', 'yesterday', 'd6', 'd7', 'd29'], '30 days include today');
select is(pg_temp.total(w, m),
          coalesce((select s.total_count from public.platform_signups(w, m, null, 1, 0) s), 0)::int,
          'total matches its list: ' || w || ' ' || m)
from unnest(array[1, 7, 30]) w,
     unnest(array['signups', 'email_confirmed', 'profile_completed', 'added_pet', 'opened_offer', 'claimed_offer', 'needs_look']) m;
select results_eq($$select pg_temp.total(1, m) from unnest(array['signups', 'email_confirmed', 'profile_completed', 'added_pet', 'opened_offer', 'claimed_offer']) with ordinality x(m, i) order by i$$,
  $$values (1), (1), (1), (1), (1), (1)$$, 'one person opening two offers counts once');
select set_eq($$select * from pg_temp.listed(7, 'email_confirmed')$$, array['today', 'yesterday'], 'confirmed emails');
select set_eq($$select * from pg_temp.listed(7, 'profile_completed')$$, array['today', 'yesterday'],
  'completed: a name and a city or ZIP');
select set_eq($$select * from pg_temp.listed(7, 'added_pet')$$, array['today'], 'added a pet');
select set_eq($$select * from pg_temp.listed(7, 'opened_offer')$$, array['today'], 'opened an offer');
select set_eq($$select * from pg_temp.listed(7, 'claimed_offer')$$, array['today'], 'claimed an offer');

-- All activity: members who joined long ago are in the period when they do something in it.
reset role;
insert into private.offer_opens(member_id, offer_id, opened_at, last_opened_at) values
  (pg_temp.id('petted'), pg_temp.id('live'), now() - interval '40 days', now()),
  (pg_temp.id('demopet'), pg_temp.id('live'), now() - interval '40 days', now() - interval '40 days'),
  (pg_temp.id('passedon'), pg_temp.id('live'), pg_temp.day(6) - interval '1 second', pg_temp.day(6) - interval '1 second'),
  (pg_temp.id('shelterfirst'), pg_temp.id('live'), pg_temp.day(6), pg_temp.day(6));
insert into public.pets(id, created_by, name, species, is_demo)
values ('5f200000-0000-4000-8000-000000000001', pg_temp.id('shelterfirst'), 'L2 Late Pet', 'dog', false);
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values ('5f200000-0000-4000-8000-000000000001', pg_temp.id('shelterfirst'), 'primary', 'active', now() - interval '10 days', 'onboarding');
update auth.users set email_confirmed_at = now() where id = pg_temp.id('burst1');
set local role authenticated;
select pg_temp.as_member('shelterfirst');
select lives_ok(format('select * from public.claim_structured_offer(%L, %L)', pg_temp.id('live2'), '5f200000-0000-4000-8000-000000000001'),
  'someone who joined 90 days ago claims today');
select pg_temp.be('05');
select set_eq($$select * from pg_temp.listed(1, 'claimed_offer')$$, array['today', 'shelterfirst'], 'a claim today is in today''s total');
select set_eq($$select * from pg_temp.listed(1, 'opened_offer')$$, array['today', 'petted'], 'so is opening again an offer first seen 40 days ago');
select set_eq($$select * from pg_temp.listed(7, 'opened_offer')$$, array['today', 'petted', 'shelterfirst'], '7 days start at Detroit midnight');
select set_eq($$select * from pg_temp.listed(30, 'opened_offer')$$, array['today', 'petted', 'shelterfirst', 'passedon'], 'an open 40 days ago is in no period');
select set_eq($$select * from pg_temp.listed(null, 'opened_offer')$$, array['today', 'petted', 'shelterfirst', 'passedon', 'demopet'], 'but is in all time');
select set_eq($$select * from pg_temp.listed(7, 'added_pet')$$, array['today'], 'a pet added 10 days ago is not in 7 days');
select set_eq($$select * from pg_temp.listed(30, 'added_pet')$$, array['today', 'shelterfirst'], 'and is in 30');
select set_eq($$select * from pg_temp.listed(1, 'email_confirmed')$$, array['today', 'burst1'], 'an email confirmed today is in today''s total');
select set_eq($$select * from pg_temp.listed(1, 'signups')$$, array['today'], 'sign-ups still go by the day they joined');
select ok('petted' not in (select pg_temp.listed(30, 'profile_completed')) and 'quiet' not in (select pg_temp.listed(30, 'needs_look')),
  'profiles and flags cover members who joined in the period');
select is(pg_temp.total(w, m),
          coalesce((select s.total_count from public.platform_signups(w, m, null, 1, 0) s), 0)::int,
          'total still matches its list: ' || w || ' ' || m)
from unnest(array[1, 7, 30]) w,
     unnest(array['email_confirmed', 'added_pet', 'opened_offer', 'claimed_offer']) m;

-- The list -----------------------------------------------------------------------------------
select results_eq(format($$select full_name, email, arrived_as, sign_up_method, email_confirmed, profile_completed, city, postal_code,
    pet_count, opened_count, claimed_count, last_active_at is not null, joined_at = pg_temp.day(0) + interval '1 second'
  from public.platform_signups(p_member_id => %L)$$, pg_temp.id('today')),
  $$values ('Today Person'::text, 'l2-today@example.invalid'::text, 'guardian'::text, 'email'::text, true, true,
    null::text, '48067'::text, 1, 2, 1, true, true)$$, 'every column of one sign-up');
select results_eq(format('select city, postal_code, profile_completed, profile_missing from public.platform_signups(p_member_id => %L)', pg_temp.id('d6')),
  $$values (null::text, null::text, false, array['location'])$$, 'no place is shown unless the member entered one');
select is((select arrived_as from public.platform_signups(p_member_id => pg_temp.id('shelterfirst'))), 'shelter', 'how they arrived');
select is((select count(*)::int from public.platform_signups(p_member_id => pg_temp.id('gone'))), 0, 'a deleted account is not listed');
select is((select pet_count from public.platform_signups(p_member_id => pg_temp.id('demopet'))), 0, 'a sample pet does not count');
select results_eq($$select t.k from public.platform_signups(7, 'signups', null, 1, 1) s join t on t.v = s.member_id$$,
  array['yesterday'], 'newest first, paged');
select is((select total_count from public.platform_signups(7, 'signups', null, 1, 1)), 3::bigint, 'with the whole total');
select throws_ok('select * from public.platform_signups(2)', '22023', null, 'an unknown window is refused');
select throws_ok($$select * from public.platform_signups(7, 'x')$$, '22023', null, 'an unknown measure is refused');

-- Needs a look ----------------------------------------------------------------------------------
select is(pg_temp.reasons('today'), '', 'an active new member has no reason');
select is(pg_temp.reasons('unconfirmed'), 'email_unconfirmed,no_activity', 'never confirmed, and nothing since');
select is(pg_temp.reasons('quiet'), 'no_activity', 'nothing after joining');
select is(pg_temp.reasons('petted'), '', 'a pet is activity');
select is(pg_temp.reasons('passedon'), '', 'a pet added and later passed on is still activity after joining');
select is((select count(*)::int from public.platform_signups(p_measure => 'added_pet', p_member_id => pg_temp.id('passedon'))), 1,
  'and their first pet was added');
select is((select count(*)::int from generate_series(1, 5) n where pg_temp.reasons('burst' || n) ~ 'signup_burst'), 5,
  'five sign-ups close together are all flagged');
select is((select count(*)::int from generate_series(1, 4) n where pg_temp.reasons('four' || n) ~ 'signup_burst'), 0,
  'four are not');

-- A flag blocks nothing.
select pg_temp.as_member('unconfirmed');
select lives_ok(format('select public.record_offer_open(%L)', pg_temp.id('live')), 'a flagged member carries on');
reset role;
select is((select count(*)::int from auth.users where id = pg_temp.id('unconfirmed') and banned_until is null and deleted_at is null), 1,
  'and their account is untouched');

-- An invitation counts as how they arrived only when it came before the account.
reset role;
insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason)
values (pg_temp.id('pet'), pg_temp.id('quiet'), 'co_guardian', 'active', now(), 'onboarding');
insert into public.guardianship_invitations(pet_id, invitation_kind, invited_by, inviter_guardianship_id, status, created_at, expires_at, responded_by, responded_at, resulting_guardianship_id)
select a.pet_id, 'co_guardian', a.guardian_id, a.id, 'accepted', now(), now() + interval '7 days', b.guardian_id, now(), b.id
from public.guardianships a join public.guardianships b on b.pet_id = a.pet_id and b.guardian_id = pg_temp.id('quiet')
where a.pet_id = pg_temp.id('pet') and a.guardian_id = pg_temp.id('petted');
select is((select r.arrived_as from private.l2_signup_rows() r where r.member_id = pg_temp.id('quiet')), 'guardian',
  'a member invited after joining did not arrive by invitation');
update auth.users set created_at = now() + interval '1 second' where id = pg_temp.id('quiet');
select is((select r.arrived_as from private.l2_signup_rows() r where r.member_id = pg_temp.id('quiet')), 'guardian_invitation',
  'a member invited before joining did');

-- A revoked administrator loses access.
update public.user_roles set revoked_at = now() where user_id = '10000000-0000-0000-0000-000000000005' and role_code = 'platform_admin';
set local role authenticated;
select pg_temp.be('05');
select throws_ok(q, '42501', null, 'a revoked administrator is refused: ' || name) from calls;

set constraints all immediate;
select * from finish();
rollback;

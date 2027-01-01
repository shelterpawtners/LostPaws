-- #607: roles on confirmation, unconfirmed sign-ups, the sign-up check and the weekly report. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid);
grant all on t to authenticated;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.person(p_k text, p_at timestamptz, p_confirmed boolean, p_type text default 'guardian', p_name text default 'Sam Lee')
returns void language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                         raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', 'sc-' || p_k || '@example.invalid', 'x',
          case when p_confirmed then p_at end, '{"provider":"email"}',
          jsonb_build_object('full_name', p_name, 'onboarding_type', p_type), p_at, p_at);
  insert into t values (p_k, v);
end $$;
create function pg_temp.roles(p_k text) returns text language sql as
  $$ select coalesce(string_agg(role_code, ','), '') from public.user_roles where user_id = pg_temp.id(p_k) $$;
create function pg_temp.week(p_back integer) returns timestamptz language sql as $$
  select (date_trunc('week', now() at time zone 'America/Detroit') - p_back * interval '7 days' + interval '1 hour') at time zone 'America/Detroit' $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Only the fixtures fall in the report weeks.
update auth.users u set created_at = now() - interval '400 days' - (x.n || ' days')::interval
from (select id, row_number() over (order by id) as n from auth.users) x where x.id = u.id;

-- Roles ---------------------------------------------------------------------------------------
select pg_temp.person('confirmed', now(), true, 'petbiz');
select pg_temp.person('new', now(), false, 'shelter');
select is(pg_temp.roles('confirmed'), 'partner_member', 'an account that starts confirmed gets its role');
select is(pg_temp.roles('new'), '', 'an unconfirmed one has none');
select is((select count(*)::int from public.participant_roles where user_id = pg_temp.id('new')), 0, 'of either kind');
select is((select full_name from public.profiles where id = pg_temp.id('new')), 'Sam Lee', 'but keeps the name that was entered');
update auth.users set email_confirmed_at = now() where id = pg_temp.id('new');
select is(pg_temp.roles('new'), 'shelter_member', 'confirming the email gives the role');
update public.user_roles set revoked_at = now() where user_id = pg_temp.id('new');
update auth.users set email_confirmed_at = now() + interval '1 second' where id = pg_temp.id('new');
select isnt((select revoked_at from public.user_roles where user_id = pg_temp.id('new')), null, 'a removed role stays removed');

-- Members and unconfirmed sign-ups -------------------------------------------------------------
select pg_temp.person('recent', now() - interval '6 days 23 hours', false);
select pg_temp.person('old1', now() - interval '8 days', false);
select pg_temp.person('old2', now() - interval '30 days', false, 'guardian', 'pvrmMbwudJIodyPWhq');
select pg_temp.person('oldused', now() - interval '31 days', false);
insert into public.pets(created_by, name, species) values (pg_temp.id('oldused'), 'SC Pet', 'dog');

set local role authenticated;
select pg_temp.be('01');
select throws_ok('select * from public.platform_unconfirmed_signups()', '42501', null, 'a Guardian cannot see the counts');
select throws_ok('select public.platform_remove_unconfirmed_signups(2)', '42501', null, 'or remove anyone');
select throws_ok('select * from public.platform_signup_report()', '42501', null, 'or read the report');
select pg_temp.be('05');
select is((select count(*)::int from public.platform_members(p_limit => 100) where not email_confirmed), 0, 'the member list leaves unconfirmed sign-ups out');
select is((select count(*)::int from public.platform_members(p_query => 'sc-old1')), 1, 'a search still finds one');
select results_eq('select removable, kept from public.platform_unconfirmed_signups()', 'values (2, 1)', 'two can go; one has a pet and stays');
create temp table before_removal as select week_start, signups, suspicious from public.platform_signup_report(12);
select throws_ok('select public.platform_remove_unconfirmed_signups(3)', '40001', null, 'a different number is refused');
select is(public.platform_remove_unconfirmed_signups(2), 2, 'the two are removed');
select results_eq('select week_start, signups, suspicious from public.platform_signup_report(12)', 'select * from before_removal', 'and the report keeps its totals');
select is(public.platform_remove_unconfirmed_signups(0), 0, 'nothing is left to remove');
reset role;
select is((select array_agg(k order by k) from t join auth.users u on u.id = t.v), array['confirmed', 'new', 'oldused', 'recent'], 'only those two are gone');
select is((select count(*)::int from private.audit_events where action = 'signup.remove_unconfirmed' and context = '{"count": 2}'), 1, 'it is recorded');

-- Sign-up check ------------------------------------------------------------------------------
create function pg_temp.check(p_name text, p_email text, p_ip text default '203.0.113.9', p_provider text default 'email') returns text language sql as $$
  select coalesce(private.check_new_signup(jsonb_build_object('metadata', jsonb_build_object('ip_address', p_ip),
    'user', jsonb_build_object('email', p_email, 'app_metadata', jsonb_build_object('provider', p_provider),
                               'user_metadata', jsonb_build_object('full_name', p_name))))->'error'->>'http_code', 'ok') $$;
select is(pg_temp.check(n, 'a@example.com', null), 'ok', 'a real name passes: ' || n)
from unnest(array['Sam Lee', 'Siobhan O''Neill-McDonald', 'JoAnne MacArthur', 'Wolfeschlegelsteinhausen', 'MCDONALD', 'Zoë', '李小龍', 'RoyalOakPetShop', '']) n;
select is(pg_temp.check('pvrmMbwudJIodyPWhq', 'a@example.com', null), '422', 'random letters do not');
select is(pg_temp.check('pvrmMbwudJIodyPWhq', 'a@example.com', null, 'google'), 'ok', 'Google accounts are not checked here');
select is(pg_temp.check('Sam Lee', e, null), '422', 'a throwaway address does not: ' || e) from unnest(array['a@mailinator.com', 'a@Mail.YOPMAIL.com']) e;
select is(pg_temp.check('Sam Lee', 'a@notmailinator.com', null), 'ok', 'a similar address does');
select is((select count(*)::int from generate_series(1, 20) where pg_temp.check('Sam Lee', 'a@example.com') = 'ok'), 20, 'twenty an hour from one network');
select is(pg_temp.check('Sam Lee', 'a@example.com'), '422', 'then a wait');
select is(pg_temp.check('Sam Lee', 'a@example.com', '203.0.113.10'), 'ok', 'for that network only');
select is((select count(*)::int from generate_series(1, 20) n where pg_temp.check('Sam Lee', 'a@example.com', '2001:db8:1:2::' || n) = 'ok'), 20, 'an IPv6 home');
select is(pg_temp.check('Sam Lee', 'a@example.com', '2001:db8:1:2:ffff::1'), '422', 'is one network');
select is((select count(*)::int from private.signup_checks where network_hash !~ '^[0-9a-f]{64}$'), 0, 'only a hash is stored, never an address');
update private.signup_checks set checked_at = now() - interval '25 hours';
select is(pg_temp.check('Sam Lee', 'a@example.com'), 'ok', 'and the wait ends');
select is((select count(*)::int from private.signup_checks where network_hash is not null), 1, 'the network part is cleared after a day');
select is(private.check_new_signup('{}'::jsonb), '{}'::jsonb, 'an empty event is allowed');
select is(private.check_new_signup('{"user": 5, "metadata": []}'::jsonb), '{}'::jsonb, 'and a broken one');
select is(pg_temp.check('Sam Lee', 'a@example.com', 'not an address'), 'ok', 'and an unreadable network');
select ok(has_function_privilege('supabase_auth_admin', 'private.check_new_signup(jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'private.check_new_signup(jsonb)', 'execute')
      and not has_function_privilege('anon', 'private.check_new_signup(jsonb)', 'execute'), 'only Auth can call it');

-- Report -------------------------------------------------------------------------------------
delete from auth.users u using t where u.id = t.v and t.k <> 'oldused';
delete from private.removed_signups;
delete from private.signup_checks;
delete from public.pets where name = 'SC Pet';
delete from auth.users where id = pg_temp.id('oldused');
delete from t;
-- Spread over days so nearby sign-ups are not themselves a flag.
select pg_temp.person('w' || w || '-' || n, pg_temp.week(w) + n * interval '12 hours', n % 2 = 0) from generate_series(1, 4) w, generate_series(1, 5) n;
select pg_temp.person('now' || n, pg_temp.week(0) + n * interval '1 second', true, 'guardian', case when n = 1 then 'pvrmMbwudJIodyPWhq' else 'Sam Lee' end)
from generate_series(1, 10) n;
insert into private.signup_checks(outcome) values ('random_name'), ('too_many'), ('allowed');
set local role authenticated;
select pg_temp.be('05');
select results_eq('select signups, confirmed, unconfirmed, suspicious, refused, usual, jump from public.platform_signup_report(2)',
  $$values (10, 10, 0, 10, 2, 5.0, false), (5, 2, 3, 0, 0, 3.8, false)$$, 'twice the usual is not yet a jump');
reset role;
select pg_temp.person('now11', pg_temp.week(0) + interval '20 seconds', true);
set local role authenticated;
select is((select jump from public.platform_signup_report(1)), true, 'more than twice is');
select is((select review_reasons from public.platform_signups(p_member_id => pg_temp.id('now1'))), array['signup_burst', 'random_name'], 'and the list says why');
select is((select count(*)::int from public.platform_signup_report(99)), 12, 'at most 12 weeks');

select * from finish();
rollback;

-- #607: who counts as a member, a sign-up check, and a weekly sign-up report.
--   1. An account gets its role when its email is confirmed.
--   2. The member list counts confirmed members. An administrator can remove
--      sign-ups left unconfirmed for 7 days. Nothing is removed automatically.
--   3. private.check_new_signup: the function for the Auth "before user created"
--      hook. It does nothing until the hook is switched on in Auth settings.
--   4. platform_signup_report: weekly totals with a flag on a sudden jump.
-- No existing account or role is changed by this file.

-- 1. Roles ------------------------------------------------------------------------------------
create function private.assign_signup_roles(p_user_id uuid, p_onboarding text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_onboarding text := case when p_onboarding in ('guardian', 'shelter', 'petbiz', 'rave_vendor') then p_onboarding else 'guardian' end;
begin
  insert into public.participant_roles(user_id, participant_type)
  values (p_user_id, v_onboarding::public.participant_type) on conflict do nothing;
  insert into public.user_roles(user_id, role_code)
  values (p_user_id, case when v_onboarding = 'shelter' then 'shelter_member'
                          when v_onboarding in ('petbiz', 'rave_vendor') then 'partner_member'
                          else 'guardian' end) on conflict do nothing;
end $$;
revoke all on function private.assign_signup_roles(uuid, text) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,full_name,first_name,last_name)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),
    nullif(btrim(left(btrim(new.raw_user_meta_data->>'first_name'),80)),''),
    nullif(btrim(left(btrim(new.raw_user_meta_data->>'last_name'),80)),''))
  on conflict(id) do nothing;
  if new.email_confirmed_at is not null or new.phone_confirmed_at is not null then
    perform private.assign_signup_roles(new.id, new.raw_user_meta_data->>'onboarding_type');
  end if;
  return new;
end $$;

create function private.handle_confirmed_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.assign_signup_roles(new.id, new.raw_user_meta_data->>'onboarding_type');
  return new;
end $$;
revoke all on function private.handle_confirmed_user() from public, anon, authenticated;
create trigger auth_user_confirmed after update of email_confirmed_at, phone_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and old.phone_confirmed_at is null
                     and (new.email_confirmed_at is not null or new.phone_confirmed_at is not null))
  execute function private.handle_confirmed_user();

-- 2. Members and unconfirmed sign-ups -----------------------------------------------------------
create or replace function public.platform_members(p_query text DEFAULT NULL::text, p_member_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(member_id uuid, full_name text, email text, email_confirmed boolean, joined_at timestamp with time zone, last_sign_in_at timestamp with time zone, is_admin boolean, organization_names text[], pet_count integer, sheltercard_count integer, claimed_count integer, redeemed_count integer, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with page as (
    select p.id, nullif(btrim(p.full_name), '') as name, u.email::text as email, u.email_confirmed_at,
           u.created_at, u.last_sign_in_at, count(*) over () as total
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.deleted_at is null
      and (p_member_id is null or p.id = p_member_id)
      -- The plain list and its total are members only. A search still finds an
      -- unconfirmed sign-up, so a person who never got the email can be helped.
      and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null
           or p_member_id is not null or nullif(btrim(p_query), '') is not null)
      and (nullif(btrim(p_query), '') is null
           or strpos(lower(concat_ws(' ', p.full_name, u.email)), lower(btrim(p_query))) > 0)
    order by u.created_at desc, p.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.name, l.email, l.email_confirmed_at is not null, l.created_at, l.last_sign_in_at,
         exists (select 1 from public.user_roles a where a.user_id = l.id and a.role_code = 'platform_admin' and a.revoked_at is null),
         array(select g.public_name from public.organization_memberships m join public.organizations g on g.id = m.organization_id
               where m.user_id = l.id and m.status = 'active' and not g.is_demo order by g.public_name, g.id),
         k.pets, k.cards,
         (select count(*) from public.offer_claims c where c.guardian_id = l.id and c.status <> 'cancelled' and not c.is_demo)::integer,
         (select count(*) from public.redemptions r where r.guardian_id = l.id and r.status in ('confirmed', 'disputed') and not r.is_demo)::integer,
         l.total
  from page l
  cross join lateral (
    select count(*)::integer as pets,
           count(*) filter (where exists (select 1 from public.pawsport_certificates c
             where c.pet_id = t.id and not c.is_demo and private.s1_certificate_stands(c)))::integer as cards
    from public.guardianships s join public.pets t on t.id = s.pet_id
    where s.guardian_id = l.id and s.status = 'active' and not t.is_demo) k
  order by l.created_at desc, l.id;
end $function$
;

-- Joined-week totals of removed sign-ups, so the weekly report stays true. No personal data.
create table private.removed_signups (
  week_start date primary key,
  total integer not null check (total >= 0),
  suspicious integer not null check (suspicious >= 0)
);
alter table private.removed_signups enable row level security;
revoke all on private.removed_signups from public, anon, authenticated;

-- Sign-ups left unconfirmed for 7 days and never used. has_records: something
-- besides its own profile and role points at the account, so it is kept.
create function private.stale_signups()
returns table(user_id uuid, has_records boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_used uuid[] := '{}';
  v_hit uuid[];
  r record;
begin
  select coalesce(array_agg(u.id), '{}') into v_ids from auth.users u
  where u.email_confirmed_at is null and u.phone_confirmed_at is null and u.last_sign_in_at is null
    and u.deleted_at is null and u.created_at < now() - interval '7 days';
  if cardinality(v_ids) > 0 then
    for r in
      select c.conrelid::regclass as rel, a.attname as col
      from pg_catalog.pg_constraint c
      join pg_catalog.pg_class t on t.oid = c.conrelid
      join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
        and t.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
        and not (c.conrelid = 'public.profiles'::regclass and a.attname = 'id')
        and not (c.conrelid in ('public.user_roles'::regclass, 'public.participant_roles'::regclass) and a.attname = 'user_id')
    loop
      execute format('select array_agg(distinct x.%I) from %s x where x.%I = any($1)', r.col, r.rel, r.col)
        into v_hit using v_ids;
      v_used := v_used || coalesce(v_hit, '{}');
    end loop;
    -- A role somebody gave or took away is a record too.
    select v_used || coalesce(array_agg(ur.user_id), '{}') into v_used from public.user_roles ur
    where ur.user_id = any(v_ids) and (ur.role_code = 'platform_admin' or ur.revoked_at is not null);
  end if;
  return query select i, i = any(v_used) from unnest(v_ids) i;
end $$;
revoke all on function private.stale_signups() from public, anon, authenticated;

create function public.platform_unconfirmed_signups()
returns table(waiting integer, removable integer, kept integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with s as materialized (select * from private.stale_signups())
  select (select count(*) from auth.users u where u.email_confirmed_at is null and u.phone_confirmed_at is null
            and u.deleted_at is null)::integer,
         (select count(*) from s where not s.has_records)::integer,
         (select count(*) from s where s.has_records)::integer;
end $$;
revoke all on function public.platform_unconfirmed_signups() from public, anon, authenticated;
grant execute on function public.platform_unconfirmed_signups() to authenticated;
comment on function public.platform_unconfirmed_signups() is
  '#607: unconfirmed sign-ups in all, those that can be removed (7 days old, never used), and old ones kept because something refers to them. Administrators only.';

-- 3. Sign-up check ----------------------------------------------------------------------------
create table private.throwaway_email_domains (
  domain text primary key check (domain = lower(domain))
);
alter table private.throwaway_email_domains enable row level security;
revoke all on private.throwaway_email_domains from public, anon, authenticated;
insert into private.throwaway_email_domains(domain) values
  ('0-mail.com'), ('10minutemail.com'), ('10minutemail.net'), ('20minutemail.com'), ('33mail.com'),
  ('burnermail.io'), ('byom.de'), ('crazymailing.com'), ('deadaddress.com'), ('discard.email'),
  ('discardmail.com'), ('dispostable.com'), ('dropmail.me'), ('emailfake.com'), ('emailondeck.com'),
  ('fakeinbox.com'), ('fakemail.net'), ('fakemailgenerator.com'), ('generator.email'), ('getairmail.com'),
  ('getnada.com'), ('grr.la'), ('guerrillamail.biz'), ('guerrillamail.com'), ('guerrillamail.de'),
  ('guerrillamail.net'), ('guerrillamail.org'), ('guerrillamailblock.com'), ('harakirimail.com'),
  ('inboxbear.com'), ('inboxkitten.com'), ('incognitomail.org'), ('jetable.org'), ('mail-temp.com'), ('mail.tm'),
  ('mailcatch.com'), ('maildrop.cc'), ('mailinator.com'), ('mailinator.net'), ('mailnesia.com'), ('mailpoof.com'),
  ('mailsac.com'), ('mailtemp.net'), ('meltmail.com'), ('minuteinbox.com'), ('mintemail.com'), ('mohmal.com'),
  ('moakt.com'), ('mytemp.email'), ('mytrashmail.com'), ('nada.email'), ('sharklasers.com'), ('spam4.me'),
  ('spambog.com'), ('spamgourmet.com'), ('temp-mail.io'), ('temp-mail.org'), ('tempail.com'), ('tempinbox.com'),
  ('tempmail.com'), ('tempmail.dev'), ('tempmail.net'), ('tempmail.plus'), ('tempmailaddress.com'),
  ('tempmailo.com'), ('tempr.email'), ('throwawaymail.com'), ('tmpmail.net'), ('tmpmail.org'), ('trash-mail.com'),
  ('trashmail.com'), ('trashmail.de'), ('trashmail.net'), ('wegwerfmail.de'), ('yopmail.com'), ('yopmail.fr'),
  ('yopmail.net');

create function private.email_is_throwaway(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.throwaway_email_domains d
    cross join lateral (select lower(split_part(p_email, '@', 2)) as host) h
    where h.host = d.domain or right(h.host, length(d.domain) + 1) = '.' || d.domain)
$$;
revoke all on function private.email_is_throwaway(text) from public, anon, authenticated;

-- One word of 12 or more letters that changes from lower to upper case 3 or more times.
create function private.name_looks_random(p_name text)
returns boolean language sql immutable set search_path = '' as $$
  select exists (
    select 1 from regexp_split_to_table(coalesce(left(p_name, 400), ''), '\s+') w
    where w collate "C" ~ '^[A-Za-z]{12,}$'
      -- RoyalOakPetShop is a name somebody typed without spaces.
      and w collate "C" !~ '^([A-Z][a-z]+)+$'
      and (select count(*) from regexp_matches(w collate "C", '[a-z][A-Z]', 'g')) >= 3)
$$;
revoke all on function private.name_looks_random(text) from public, anon, authenticated;

-- The network part is a keyed hash, cleared after 24 hours. Outcomes stay 90 days for the report.
create table private.signup_check_key (
  only_row boolean primary key default true check (only_row),
  key text not null
);
alter table private.signup_check_key enable row level security;
revoke all on private.signup_check_key from public, anon, authenticated;
insert into private.signup_check_key(key) values (gen_random_uuid()::text || gen_random_uuid()::text);

create table private.signup_checks (
  id bigint generated always as identity primary key,
  checked_at timestamptz not null default now(),
  outcome text not null check (outcome in ('allowed', 'random_name', 'throwaway_email', 'too_many')),
  network_hash text
);
create index signup_checks_at_idx on private.signup_checks(checked_at);
create index signup_checks_network_idx on private.signup_checks(network_hash, checked_at) where network_hash is not null;
alter table private.signup_checks enable row level security;
revoke all on private.signup_checks from public, anon, authenticated;

create function private.check_new_signup(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user jsonb := event->'user';
  v_meta jsonb := event->'user'->'user_metadata';
  v_ip inet;
  v_hash text;
  v_outcome text := 'allowed';
  v_message text;
begin
  -- Google and Facebook run their own checks.
  if coalesce(v_user->'app_metadata'->>'provider', 'email') <> 'email' then
    return '{}'::jsonb;
  end if;
  begin
    v_ip := nullif(event->'metadata'->>'ip_address', '')::inet;
  exception when others then
    v_ip := null;
  end;
  if v_ip is not null then
    -- One home or phone network often holds a whole IPv6 /64.
    v_ip := network(set_masklen(v_ip, case when family(v_ip) = 6 then 64 else 32 end));
    select encode(sha256(convert_to(k.key || '|' || v_ip::text, 'UTF8')), 'hex') into v_hash from private.signup_check_key k;
  end if;

  if private.name_looks_random(v_meta->>'full_name') or private.name_looks_random(v_meta->>'first_name')
     or private.name_looks_random(v_meta->>'last_name') then
    v_outcome := 'random_name';
    v_message := 'Please check the name and enter it the way you normally write it.';
  elsif private.email_is_throwaway(v_user->>'email') then
    v_outcome := 'throwaway_email';
    v_message := 'Please use an email address you plan to keep. Temporary email services are not accepted.';
  elsif v_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('signup_check:' || v_hash, 0));
    -- Generous, so a whole event on one Wi-Fi network can still join.
    if (select count(*) from private.signup_checks c
        where c.network_hash = v_hash and c.outcome = 'allowed' and c.checked_at > now() - interval '1 hour') >= 20 then
      v_outcome := 'too_many';
      v_message := 'Many accounts were just created from this network. Please try again in an hour.';
    end if;
  end if;

  update private.signup_checks set network_hash = null
  where network_hash is not null and checked_at < now() - interval '24 hours';
  delete from private.signup_checks where checked_at < now() - interval '90 days';
  insert into private.signup_checks(outcome, network_hash) values (v_outcome, v_hash);

  if v_message is not null then
    return jsonb_build_object('error', jsonb_build_object('http_code', 422, 'message', v_message));
  end if;
  return '{}'::jsonb;
exception when others then
  -- A fault in this check must never stop a real person from joining.
  return '{}'::jsonb;
end $$;
revoke all on function private.check_new_signup(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.check_new_signup(jsonb) to supabase_auth_admin;
comment on function private.check_new_signup(jsonb) is
  '#607: for the Auth before-user-created hook. Email sign-ups only. Allows the sign-up if the check itself fails.';

-- 4. Reasons and weekly report ------------------------------------------------------------------
create or replace function private.l2_signup_rows()
 RETURNS TABLE(member_id uuid, full_name text, email text, joined_at timestamp with time zone, arrived_as text, sign_up_method text, email_confirmed boolean, profile_completed boolean, profile_missing text[], city text, postal_code text, pet_count integer, opened_count integer, claimed_count integer, last_active_at timestamp with time zone, review_reasons text[], confirmed_at timestamp with time zone, pet_added_at timestamp with time zone, last_opened_at timestamp with time zone, last_claimed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with accounts as (
    select u.id, u.email::text as email, u.created_at, u.email_confirmed_at, u.last_sign_in_at,
           u.raw_app_meta_data, u.raw_user_meta_data,
           count(*) over (order by u.created_at
                          range between interval '30 minutes' preceding and interval '30 minutes' following) as nearby
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.deleted_at is null
  )
  select a.id, nullif(btrim(p.full_name), ''), a.email, a.created_at,
         -- An invitation is how they arrived only when it came before the account.
         case
           when exists (select 1 from private.adoption_activations x
                        where x.accepted_by = a.id and x.created_at <= a.created_at) then 'adoption_invitation'
           when exists (select 1 from public.guardianship_invitations i
                        where i.responded_by = a.id and i.status = 'accepted' and not i.is_demo
                          and i.created_at <= a.created_at) then 'guardian_invitation'
           when a.raw_user_meta_data->>'onboarding_type' in ('shelter', 'petbiz', 'rave_vendor')
             then a.raw_user_meta_data->>'onboarding_type'
           else 'guardian'
         end,
         coalesce(a.raw_app_meta_data->>'provider', 'email'),
         a.email_confirmed_at is not null,
         cardinality(m.missing) = 0,
         m.missing,
         d.city, d.postal_code,
         pets.n, opens.n, claims.n,
         greatest(a.last_sign_in_at, pets.latest, opens.latest, claims.latest),
         array_remove(array[
           case when a.email_confirmed_at is null and a.created_at < now() - interval '24 hours'
                then 'email_unconfirmed' end,
           case when a.nearby >= 5 then 'signup_burst' end,
           case when private.name_looks_random(p.full_name) then 'random_name' end,
           case when private.email_is_throwaway(a.email) then 'throwaway_email' end,
           case when a.created_at < now() - interval '7 days' and not pets.ever and claims.n = 0 and opens.n = 0
                     and not exists (select 1 from public.organization_memberships om
                                     where om.user_id = a.id and om.status = 'active')
                then 'no_activity' end
         ], null),
         a.email_confirmed_at, pets.latest, opens.latest, claims.latest
  from accounts a
  join public.profiles p on p.id = a.id
  left join public.guardian_private_details d on d.guardian_id = a.id
  cross join lateral (
    select array_remove(array[
      case when nullif(btrim(p.full_name), '') is null then 'name' end,
      case when nullif(btrim(d.city), '') is null and nullif(btrim(d.postal_code), '') is null then 'location' end
    ], null) as missing) m
  cross join lateral (
    -- n: looked after now. ever: added at any time, even if since passed on.
    select count(*) filter (where s.status = 'active')::integer as n, count(*) > 0 as ever,
           max(s.started_at) as latest
    from public.guardianships s join public.pets t on t.id = s.pet_id
    where s.guardian_id = a.id and not t.is_demo) pets
  cross join lateral (
    select count(*)::integer as n, max(v.last_opened_at) as latest
    from private.offer_opens v where v.member_id = a.id) opens
  cross join lateral (
    select count(*)::integer as n, max(c.claimed_at) as latest
    from public.offer_claims c
    where c.guardian_id = a.id and c.status <> 'cancelled' and not c.is_demo) claims
$function$
;

create function public.platform_remove_unconfirmed_signups(p_expected integer)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_removed integer;
begin
  perform private.cl04_require_admin();
  perform pg_advisory_xact_lock(hashtextextended('remove_unconfirmed_signups', 0));
  select coalesce(array_agg(s.user_id), '{}') into v_ids from private.stale_signups() s where not s.has_records;
  if p_expected is distinct from cardinality(v_ids) then
    raise exception 'The number changed. Reload the page and check it again.' using errcode = '40001';
  end if;
  insert into private.removed_signups as t(week_start, total, suspicious)
  select date_trunc('week', r.joined_at at time zone 'America/Detroit')::date, count(*),
         count(*) filter (where r.review_reasons && array['random_name', 'throwaway_email', 'signup_burst'])
  from private.l2_signup_rows() r where r.member_id = any(v_ids) group by 1
  on conflict (week_start) do update set total = t.total + excluded.total, suspicious = t.suspicious + excluded.suspicious;
  -- Checked again here: a person may confirm while the page is open.
  delete from auth.users u where u.id = any(v_ids) and u.email_confirmed_at is null
    and u.phone_confirmed_at is null and u.last_sign_in_at is null;
  get diagnostics v_removed = row_count;
  if v_removed <> cardinality(v_ids) then
    raise exception 'The number changed. Reload the page and check it again.' using errcode = '40001';
  end if;
  insert into private.audit_events(actor_id, action, target_type, outcome, context)
  values ((select auth.uid()), 'signup.remove_unconfirmed', 'auth_user', 'removed', jsonb_build_object('count', v_removed));
  return v_removed;
end $$;
revoke all on function public.platform_remove_unconfirmed_signups(integer) from public, anon, authenticated;
grant execute on function public.platform_remove_unconfirmed_signups(integer) to authenticated;
comment on function public.platform_remove_unconfirmed_signups(integer) is
  '#607: permanently removes the sign-ups platform_unconfirmed_signups counts as removable. p_expected must match that count. Administrators only.';

create function public.platform_signup_report(p_weeks integer default 8)
returns table(week_start date, signups integer, confirmed integer, unconfirmed integer, suspicious integer,
              refused integer, usual numeric, jump boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_weeks integer := greatest(1, least(coalesce(p_weeks, 8), 12));
  v_this date := date_trunc('week', now() at time zone 'America/Detroit')::date;
begin
  perform private.cl04_require_admin();
  return query
  with weeks as (
    select (v_this - 7 * n)::date as w from generate_series(0, v_weeks + 3) n
  ), people as (
    select date_trunc('week', r.joined_at at time zone 'America/Detroit')::date as w, count(*)::integer as n,
           count(*) filter (where r.email_confirmed)::integer as ok,
           count(*) filter (where r.review_reasons && array['random_name', 'throwaway_email', 'signup_burst'])::integer as odd
    from private.l2_signup_rows() r group by 1
  ), stopped as (
    select date_trunc('week', c.checked_at at time zone 'America/Detroit')::date as w, count(*)::integer as n
    from private.signup_checks c where c.outcome <> 'allowed' group by 1
  ), totals as (
    select k.w, coalesce(p.n, 0) + coalesce(d.total, 0) as n, coalesce(p.ok, 0) as ok,
           coalesce(p.odd, 0) + coalesce(d.suspicious, 0) as odd, coalesce(s.n, 0) as stopped
    from weeks k left join people p on p.w = k.w left join stopped s on s.w = k.w
    left join private.removed_signups d on d.week_start = k.w
  ), compared as (
    select t.*, avg(t.n) over (order by t.w rows between 4 preceding and 1 preceding) as before
    from totals t
  )
  select c.w, c.n, c.ok, c.n - c.ok, c.odd, c.stopped, round(coalesce(c.before, 0), 1),
         c.n >= 10 and c.n > 2 * coalesce(c.before, 0)
  from compared c where c.w > v_this - 7 * v_weeks order by c.w desc;
end $$;
revoke all on function public.platform_signup_report(integer) from public, anon, authenticated;
grant execute on function public.platform_signup_report(integer) to authenticated;
comment on function public.platform_signup_report(integer) is
  '#607: sign-ups per Detroit week (Monday start), newest first. usual is the average of the 4 weeks before. jump: 10 or more and over twice the usual. Administrators only.';

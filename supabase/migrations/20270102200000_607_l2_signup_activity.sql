-- #607 L2: administrator view of sign-ups and what members do next.
--   1. private.offer_opens: the first and latest time a signed-in member opened
--      an offer. Member, offer and times only. No address, device or tracker.
--   2. platform_signup_totals and platform_signups: both read
--      private.l2_signup_rows(), so every total has its list. Owner decision 2026-12-31: a period
--      shows what members did in it, whenever they joined.
-- Additive. The "needs a look" reasons only inform; nothing is blocked.

create table private.offer_opens (
  member_id uuid not null references auth.users(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  opened_at timestamptz not null default now(),
  last_opened_at timestamptz not null default now(),
  primary key (member_id, offer_id)
);
create index offer_opens_offer_idx on private.offer_opens(offer_id);
alter table private.offer_opens enable row level security;
revoke all on private.offer_opens from public, anon, authenticated;

create function public.record_offer_open(p_offer_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  insert into private.offer_opens(member_id, offer_id)
  select v_uid, o.id from public.offers o
  where o.id = p_offer_id and o.status = 'active' and not o.is_demo
  on conflict (member_id, offer_id) do update set last_opened_at = excluded.last_opened_at;
end $$;
revoke all on function public.record_offer_open(uuid) from public, anon, authenticated;
grant execute on function public.record_offer_open(uuid) to authenticated;
comment on function public.record_offer_open(uuid) is
  '#607: notes the caller''s first and latest open of a live offer. Member, offer and times only.';

-- The one definition behind every total and list. Callers check authorization.
create function private.l2_signup_rows()
returns table(member_id uuid, full_name text, email text, joined_at timestamptz, arrived_as text, sign_up_method text,
              email_confirmed boolean, profile_completed boolean, profile_missing text[], city text, postal_code text,
              pet_count integer, opened_count integer, claimed_count integer, last_active_at timestamptz,
              review_reasons text[], confirmed_at timestamptz, pet_added_at timestamptz,
              last_opened_at timestamptz, last_claimed_at timestamptz)
language sql stable security definer set search_path = '' as $$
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
$$;
revoke all on function private.l2_signup_rows() from public, anon, authenticated;

-- Whether the member did the thing in the last p_days Detroit days (null: ever).
-- Each time is the latest one, so it falls in the period if any did. A profile
-- has no completion time and a flag is not an action: both follow the join date.
create function private.l2_counts(p_joined_at timestamptz, p_confirmed_at timestamptz, p_completed boolean,
                                  p_pet_added_at timestamptz, p_opened_at timestamptz, p_claimed_at timestamptz,
                                  p_reasons text[], p_days integer, p_measure text)
returns boolean language sql stable set search_path = '' as $$
  select x.done_at is not null
     and (p_days is null
          or x.done_at >= ((now() at time zone 'America/Detroit')::date - (p_days - 1))::timestamp
                          at time zone 'America/Detroit')
  from (select case p_measure
                 when 'signups' then p_joined_at
                 when 'email_confirmed' then p_confirmed_at
                 when 'profile_completed' then case when p_completed then p_joined_at end
                 when 'added_pet' then p_pet_added_at
                 when 'opened_offer' then p_opened_at
                 when 'claimed_offer' then p_claimed_at
                 when 'needs_look' then case when cardinality(p_reasons) > 0 then p_joined_at end
               end as done_at) x
$$;
revoke all on function private.l2_counts(timestamptz, timestamptz, boolean, timestamptz, timestamptz, timestamptz, text[], integer, text)
  from public, anon, authenticated;

create function public.platform_signup_totals()
returns table(window_days integer, measure text, total integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with r as materialized (select * from private.l2_signup_rows())
  select w.days, k.name,
         (select count(*) from r where private.l2_counts(r.joined_at, r.confirmed_at, r.profile_completed,
            r.pet_added_at, r.last_opened_at, r.last_claimed_at, r.review_reasons, w.days, k.name))::integer
  from unnest(array[1, 7, 30]) with ordinality as w(days, i)
  cross join unnest(array['signups', 'email_confirmed', 'profile_completed', 'added_pet', 'opened_offer',
                          'claimed_offer', 'needs_look']) with ordinality as k(name, i)
  order by w.i, k.i;
end $$;
revoke all on function public.platform_signup_totals() from public, anon, authenticated;
grant execute on function public.platform_signup_totals() to authenticated;
comment on function public.platform_signup_totals() is
  '#607: how many members did each thing today, in 7 and in 30 Detroit days, whenever they joined. Administrators only.';

create function public.platform_signups(p_days integer default null, p_measure text default 'signups',
                                        p_member_id uuid default null,
                                        p_limit integer default 50, p_offset integer default 0)
returns table(member_id uuid, full_name text, email text, joined_at timestamptz, arrived_as text, sign_up_method text,
              email_confirmed boolean, profile_completed boolean, profile_missing text[], city text, postal_code text,
              pet_count integer, opened_count integer, claimed_count integer, last_active_at timestamptz,
              review_reasons text[], total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if p_days is not null and p_days not in (1, 7, 30) then
    raise exception 'Use 1, 7 or 30 days' using errcode = '22023';
  end if;
  if coalesce(p_measure, 'signups') not in ('signups', 'email_confirmed', 'profile_completed', 'added_pet',
                                            'opened_offer', 'claimed_offer', 'needs_look') then
    raise exception 'Unknown measure' using errcode = '22023';
  end if;
  return query
  select r.member_id, r.full_name, r.email, r.joined_at, r.arrived_as, r.sign_up_method, r.email_confirmed,
         r.profile_completed, r.profile_missing, r.city, r.postal_code, r.pet_count, r.opened_count, r.claimed_count,
         r.last_active_at, r.review_reasons, count(*) over ()
  from private.l2_signup_rows() r
  where (p_member_id is null or r.member_id = p_member_id)
    and private.l2_counts(r.joined_at, r.confirmed_at, r.profile_completed, r.pet_added_at, r.last_opened_at,
                          r.last_claimed_at, r.review_reasons, p_days, coalesce(p_measure, 'signups'))
  order by r.joined_at desc, r.member_id
  limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0));
end $$;
revoke all on function public.platform_signups(integer, text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.platform_signups(integer, text, uuid, integer, integer) to authenticated;
comment on function public.platform_signups(integer, text, uuid, integer, integer) is
  '#607: the members behind a platform_signup_totals number, newest first, at most 100 a page. Administrators only.';

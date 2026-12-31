-- #607: monthly business redemption reports. Connects the unanswered-report
-- rules (OWN-15, src/lib/redemption-reports) to stored history.
--
--   * One report per business per Detroit calendar month, from December 2026.
--     Day 0 is the 1st of the following month.
--   * Owner schedule of 2026-12-31: due notice on day 0, reminder on day 7, late
--     warning on day 14, final reminder on day 21, officially late from day 30.
--     A suspension is pending from day 46.
--   * A suspension is recorded only when a warning was delivered. Nothing sends
--     or delivers one yet, so no real suspension can happen.
--   * A dispute takes the redemption out of the report's count and goes to an
--     administrator. After day 7 it is marked late.
--   * A complete report clears a pending suspension. A complete report, or an
--     administrator with a note, lifts a suspension.
--
-- Redemption rows, pledges and money are not touched.

create table public.business_report_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  organization_id uuid not null references public.organizations(id),
  month date not null check (month = date_trunc('month', month::timestamp)::date),
  kind text not null check (kind in ('confirmed', 'disputed', 'submitted', 'dispute_upheld', 'dispute_rejected',
                                     'reminder_due', 'warning_due', 'warning_delivered', 'suspended', 'suspension_lifted')),
  redemption_id uuid references public.redemptions(id),
  step_day integer,
  note text check (note is null or char_length(note) <= 1000),
  actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index business_report_events_report_idx on public.business_report_events(organization_id, month, kind);
create index business_report_events_redemption_idx on public.business_report_events(redemption_id, seq);
create index business_report_events_actor_idx on public.business_report_events(actor_id);
-- Each step of a report's clock happens once.
create unique index business_report_events_once_idx on public.business_report_events(organization_id, month, kind, coalesce(step_day, -1))
  where kind in ('submitted', 'reminder_due', 'warning_due', 'suspended', 'suspension_lifted');
-- data-api-private: public.business_report_events (read and written only through the functions below)
alter table public.business_report_events enable row level security;
revoke all on public.business_report_events from public, anon, authenticated;
revoke update, delete, truncate on public.business_report_events from service_role;

create function private.br_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Report history cannot be changed' using errcode = '55000';
end $$;
revoke all on function private.br_append_only() from public, anon, authenticated;
create trigger business_report_events_append_only before update or delete on public.business_report_events
  for each row execute function private.br_append_only();

create function private.br_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Detroit')::date
$$;

create function private.br_lines(p_organization_id uuid, p_month date)
returns table(redemption_id uuid, redeemed_at timestamptz, offer_title text, redemption_status text, answer text,
              answer_note text, answered_at timestamptz, is_late boolean, review_outcome text, counted boolean)
language sql stable set search_path = '' as $$
  select r.id, r.confirmed_at, v.title, r.status, a.kind, a.note, a.created_at,
         coalesce(a.kind = 'disputed'
           and (a.created_at at time zone 'America/Detroit')::date - (p_month + interval '1 month')::date > 7, false),
         case d.kind when 'dispute_upheld' then 'upheld' when 'dispute_rejected' then 'rejected' end,
         r.status = 'confirmed' and (a.kind is distinct from 'disputed' or coalesce(d.kind = 'dispute_rejected', false))
  from public.redemptions r
  join public.offer_versions v on v.id = r.offer_version_id
  left join lateral (select e.kind, e.note, e.created_at from public.business_report_events e
                     where e.redemption_id = r.id and e.kind in ('confirmed', 'disputed')
                     order by e.seq desc limit 1) a on true
  left join lateral (select e.kind from public.business_report_events e
                     where e.redemption_id = r.id and e.kind in ('dispute_upheld', 'dispute_rejected')
                     order by e.seq desc limit 1) d on true
  where r.partner_organization_id = p_organization_id and not r.is_demo
    and r.status in ('confirmed', 'disputed', 'reversed')
    and r.confirmed_at >= p_month::timestamp at time zone 'America/Detroit'
    and r.confirmed_at < (p_month::timestamp + interval '1 month') at time zone 'America/Detroit'
$$;

create function private.br_report_rows(p_organization_id uuid, p_today date)
returns table(month date, opened_on date, day_number integer, state text, redemption_count integer,
              unanswered_count integer, disputed_count integer, counted_count integer, submitted_at timestamptz,
              next_due_on date)
language sql stable set search_path = '' as $$
  with months as (
    select distinct date_trunc('month', r.confirmed_at at time zone 'America/Detroit')::date m
    from public.redemptions r
    where r.partner_organization_id = p_organization_id and not r.is_demo
      and r.confirmed_at is not null
      -- A month with only reversed redemptions has nothing to report, unless it already led to a suspension.
      and (r.status in ('confirmed', 'disputed')
           or (r.status = 'reversed' and exists (
                 select 1 from public.business_report_events e
                 where e.organization_id = p_organization_id and e.kind = 'suspended'
                   and e.month = date_trunc('month', r.confirmed_at at time zone 'America/Detroit')::date)))
  ), reports as (
    select m, (m + interval '1 month')::date opened, p_today - (m + interval '1 month')::date as day
    from months where m >= date '2026-12-01' and (m + interval '1 month')::date <= p_today
  )
  select q.m, q.opened, q.day,
    case when s.at is not null then 'submitted'
         when exists (select 1 from public.business_report_events e
                      where e.organization_id = p_organization_id and e.month = q.m and e.kind = 'suspended')
          and not exists (select 1 from public.business_report_events e
                          where e.organization_id = p_organization_id and e.month = q.m and e.kind = 'suspension_lifted')
           then 'suspended'
         -- Lifted once, a month is overdue but never suspended again.
         when q.day > 45 and not exists (select 1 from public.business_report_events e
                          where e.organization_id = p_organization_id and e.month = q.m and e.kind = 'suspension_lifted')
           then 'suspension_pending'
         when q.day >= 30 then 'late'
         when q.day >= 14 then 'warning_due'
         else 'open' end,
    l.total, l.unanswered, l.disputed, l.counted, s.at,
    case when s.at is null then
      (select min(q.opened + x.d) from unnest(array[7, 14, 21, 30, 46]) x(d) where x.d > q.day) end
  from reports q
  cross join lateral (
    select count(*)::integer total,
           count(*) filter (where b.answer is null and b.redemption_status <> 'reversed')::integer unanswered,
           count(*) filter (where b.answer = 'disputed')::integer disputed,
           count(*) filter (where b.counted)::integer counted
    from private.br_lines(p_organization_id, q.m) b) l
  left join lateral (select e.created_at at from public.business_report_events e
                     where e.organization_id = p_organization_id and e.month = q.m and e.kind = 'submitted') s on true
  order by q.m desc
$$;

-- Records what has fallen due. Sends nothing.
create function private.br_run_clock(p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  rec record;
  v_added integer := 0;
  v_rows integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business_report_clock', 0));
  for rec in
    select o.org, q.month, q.day_number, q.state
    from (select distinct r.partner_organization_id org from public.redemptions r where not r.is_demo) o
    join public.organizations g on g.id = o.org and not g.is_demo
    cross join lateral private.br_report_rows(o.org, p_today) q
    where q.state <> 'submitted'
  loop
    -- Only the newest reminder is recorded. The late warning is never skipped.
    insert into public.business_report_events(organization_id, month, kind, step_day)
    values (rec.org, rec.month, 'reminder_due',
            case when rec.day_number >= 21 then 21 when rec.day_number >= 7 then 7 else 0 end)
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    v_added := v_added + v_rows;
    if rec.day_number >= 14 then
      insert into public.business_report_events(organization_id, month, kind, step_day)
      values (rec.org, rec.month, 'warning_due', 14) on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_added := v_added + v_rows;
    end if;
    if rec.state = 'suspension_pending' and exists (
         select 1 from public.business_report_events e
         where e.organization_id = rec.org and e.month = rec.month and e.kind = 'warning_delivered') then
      insert into public.business_report_events(organization_id, month, kind)
      values (rec.org, rec.month, 'suspended') on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_added := v_added + v_rows;
    end if;
  end loop;
  return v_added;
end $$;

create function private.br_assert_business(p_organization_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end $$;

create function private.br_assert_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if (select auth.uid()) is null or not coalesce(private.is_platform_admin(), false) then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
end $$;

revoke all on function private.br_today(), private.br_lines(uuid, date), private.br_report_rows(uuid, date),
  private.br_run_clock(date), private.br_assert_business(uuid), private.br_assert_admin()
  from public, anon, authenticated;

create function public.business_month_reports(p_organization_id uuid)
returns table(month date, opened_on date, day_number integer, state text, redemption_count integer,
              unanswered_count integer, disputed_count integer, counted_count integer, submitted_at timestamptz,
              next_due_on date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.br_assert_business(p_organization_id);
  return query select * from private.br_report_rows(p_organization_id, private.br_today());
end $$;

create function public.business_month_report_lines(p_organization_id uuid, p_month date)
returns table(redemption_id uuid, redeemed_at timestamptz, offer_title text, redemption_status text, answer text,
              answer_note text, answered_at timestamptz, is_late boolean, review_outcome text, counted boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.br_assert_business(p_organization_id);
  if not exists (select 1 from private.br_report_rows(p_organization_id, private.br_today()) q where q.month = p_month) then
    raise exception 'No report for that month' using errcode = 'P0002';
  end if;
  return query select * from private.br_lines(p_organization_id, p_month) l order by l.redeemed_at, l.redemption_id;
end $$;

create function public.answer_business_report_line(
  p_organization_id uuid, p_redemption_id uuid, p_answer text, p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_month date;
  v_status text;
  v_note text := nullif(btrim(p_note), '');
begin
  perform private.br_assert_business(p_organization_id);
  if p_answer is null or p_answer not in ('confirmed', 'disputed') then
    raise exception 'Answer confirmed or disputed' using errcode = '22023';
  end if;
  if (p_answer = 'disputed' and v_note is null) or char_length(v_note) > 1000 then
    raise exception 'A dispute needs a note of up to 1000 characters' using errcode = '22023';
  end if;
  -- The lock makes two answers to one redemption wait for each other.
  select date_trunc('month', r.confirmed_at at time zone 'America/Detroit')::date, r.status
    into v_month, v_status
  from public.redemptions r
  where r.id = p_redemption_id and r.partner_organization_id = p_organization_id and not r.is_demo
    and r.status in ('confirmed', 'disputed', 'reversed')
  for no key update;
  if not exists (select 1 from private.br_report_rows(p_organization_id, private.br_today()) q where q.month = v_month) then
    raise exception 'That redemption is not in a report' using errcode = 'P0002';
  end if;
  if v_status = 'reversed' then
    raise exception 'That redemption was reversed' using errcode = '55000';
  end if;
  if exists (select 1 from public.business_report_events e
             where e.redemption_id = p_redemption_id and e.kind in ('dispute_upheld', 'dispute_rejected')) then
    raise exception 'That dispute has been reviewed' using errcode = '55000';
  end if;
  insert into public.business_report_events(organization_id, month, kind, redemption_id, note, actor_id)
  values (p_organization_id, v_month, p_answer, p_redemption_id, v_note, (select auth.uid()));
end $$;

create function public.submit_business_month_report(p_organization_id uuid, p_month date) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_unanswered integer;
begin
  perform private.br_assert_business(p_organization_id);
  -- Waits for the clock, so a report is never suspended as it is submitted.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business_report_clock', 0));
  select q.state, q.unanswered_count into v_state, v_unanswered
  from private.br_report_rows(p_organization_id, private.br_today()) q where q.month = p_month;
  if v_state is null then
    raise exception 'No report for that month' using errcode = 'P0002';
  end if;
  if v_state = 'submitted' then
    raise exception 'That report was already submitted' using errcode = '55000';
  end if;
  if v_unanswered > 0 then
    raise exception 'Answer every redemption before submitting' using errcode = '55000';
  end if;
  insert into public.business_report_events(organization_id, month, kind, actor_id)
  values (p_organization_id, p_month, 'submitted', (select auth.uid()));
  if v_state = 'suspended' then
    insert into public.business_report_events(organization_id, month, kind, actor_id)
    values (p_organization_id, p_month, 'suspension_lifted', (select auth.uid()));
  end if;
  return now();
end $$;

create function public.platform_business_report_queue()
returns table(item_kind text, organization_id uuid, business_name text, month date, redemption_id uuid,
              opened_at timestamptz, note text, is_late boolean, state text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.br_assert_admin();
  return query
  with shops as (
    select distinct g.id, g.public_name from public.redemptions r
    join public.organizations g on g.id = r.partner_organization_id
    where not r.is_demo and not g.is_demo
  ), reports as (
    select s.id, s.public_name, q.month, q.opened_on, q.state
    from shops s cross join lateral private.br_report_rows(s.id, private.br_today()) q
  )
  select 'dispute'::text, p.id, p.public_name, p.month, l.redemption_id, l.answered_at, l.answer_note, l.is_late, 'open'::text
  from reports p cross join lateral private.br_lines(p.id, p.month) l
  where l.answer = 'disputed' and l.review_outcome is null and l.redemption_status <> 'reversed'
  union all
  select 'suspension', p.id, p.public_name, p.month, null::uuid,
         (p.opened_on + 46)::timestamp at time zone 'America/Detroit', null::text, false,
         case p.state when 'suspended' then 'suspended' else 'pending' end
  from reports p
  where p.state in ('suspension_pending', 'suspended')
    -- An administrator already lifted it.
    and not exists (select 1 from public.business_report_events e
                    where e.organization_id = p.id and e.month = p.month and e.kind = 'suspension_lifted')
  order by 6, 2;
end $$;

create function public.platform_resolve_report_dispute(p_redemption_id uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_last public.business_report_events;
begin
  perform private.br_assert_admin();
  if p_outcome is null or p_outcome not in ('upheld', 'rejected') or nullif(btrim(p_note), '') is null
     or char_length(btrim(p_note)) > 1000 then
    raise exception 'Choose upheld or rejected and add a note' using errcode = '22023';
  end if;
  perform 1 from public.redemptions r where r.id = p_redemption_id for no key update;
  select e.* into v_last from public.business_report_events e
  where e.redemption_id = p_redemption_id order by e.seq desc limit 1;
  if v_last.kind is distinct from 'disputed' then
    raise exception 'No open dispute for that redemption' using errcode = 'P0002';
  end if;
  insert into public.business_report_events(organization_id, month, kind, redemption_id, note, actor_id)
  values (v_last.organization_id, v_last.month, 'dispute_' || p_outcome, p_redemption_id, btrim(p_note), (select auth.uid()));
end $$;

-- Only a suspension that was recorded. That month is never suspended again.
create function public.platform_lift_business_suspension(p_organization_id uuid, p_month date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
begin
  perform private.br_assert_admin();
  if nullif(btrim(p_note), '') is null or char_length(btrim(p_note)) > 1000 then
    raise exception 'Add a note' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business_report_clock', 0));
  select q.state into v_state
  from private.br_report_rows(p_organization_id, private.br_today()) q where q.month = p_month;
  if v_state is distinct from 'suspended' then
    raise exception 'No suspension to lift for that month' using errcode = 'P0002';
  end if;
  insert into public.business_report_events(organization_id, month, kind, note, actor_id)
  values (p_organization_id, p_month, 'suspension_lifted', btrim(p_note), (select auth.uid()));
end $$;

create function public.platform_run_business_report_clock() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.br_assert_admin();
  return private.br_run_clock(private.br_today());
end $$;

revoke all on function public.business_month_reports(uuid), public.business_month_report_lines(uuid, date),
  public.answer_business_report_line(uuid, uuid, text, text), public.submit_business_month_report(uuid, date),
  public.platform_business_report_queue(), public.platform_resolve_report_dispute(uuid, text, text),
  public.platform_lift_business_suspension(uuid, date, text), public.platform_run_business_report_clock()
  from public, anon;
grant execute on function public.business_month_reports(uuid), public.business_month_report_lines(uuid, date),
  public.answer_business_report_line(uuid, uuid, text, text), public.submit_business_month_report(uuid, date),
  public.platform_business_report_queue(), public.platform_resolve_report_dispute(uuid, text, text),
  public.platform_lift_business_suspension(uuid, date, text), public.platform_run_business_report_clock()
  to authenticated;

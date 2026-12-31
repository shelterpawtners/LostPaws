-- #607: a late monthly report no longer suspends a business (owner decision,
-- 2026-12-31, replacing that part of D-059 row 11). Its offers keep running.
--
--   * Two notices are added: day 37 and day 46. Like the others they are
--     recorded as due. Nothing sends them.
--   * No fee is stored, calculated, shown or charged. A fee needs an amount and
--     published terms first.
--   * An administrator can still suspend a business for other reasons
--     (platform_set_organization_status).
--
-- Nothing could record a delivered warning, so no suspension row exists.

drop function public.platform_lift_business_suspension(uuid, date, text);

alter table public.business_report_events drop constraint business_report_events_kind_check;
alter table public.business_report_events add constraint business_report_events_kind_check
  check (kind in ('confirmed', 'disputed', 'submitted', 'dispute_upheld', 'dispute_rejected',
                  'reminder_due', 'warning_due', 'warning_delivered', 'late_notice_due'));
drop index public.business_report_events_once_idx;
create unique index business_report_events_once_idx on public.business_report_events(organization_id, month, kind, coalesce(step_day, -1))
  where kind in ('submitted', 'reminder_due', 'warning_due', 'late_notice_due');

create or replace function private.br_report_rows(p_organization_id uuid, p_today date)
returns table(month date, opened_on date, day_number integer, state text, redemption_count integer,
              unanswered_count integer, disputed_count integer, counted_count integer, submitted_at timestamptz,
              next_due_on date)
language sql stable set search_path = '' as $$
  with months as (
    select distinct date_trunc('month', r.confirmed_at at time zone 'America/Detroit')::date m
    from public.redemptions r
    where r.partner_organization_id = p_organization_id and not r.is_demo
      and r.confirmed_at is not null
      -- A month with only reversed redemptions has nothing to report.
      and r.status in ('confirmed', 'disputed')
  ), reports as (
    select m, (m + interval '1 month')::date opened, p_today - (m + interval '1 month')::date as day
    from months where m >= date '2026-12-01' and (m + interval '1 month')::date <= p_today
  )
  select q.m, q.opened, q.day,
    case when s.at is not null then 'submitted'
         when q.day >= 30 then 'late'
         when q.day >= 14 then 'warning_due'
         else 'open' end,
    l.total, l.unanswered, l.disputed, l.counted, s.at,
    case when s.at is null then
      (select min(q.opened + x.d) from unnest(array[7, 14, 21, 30, 37, 46]) x(d) where x.d > q.day) end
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
create or replace function private.br_run_clock(p_today date) returns integer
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
    -- Only the newer of the two late notices is recorded.
    if rec.day_number >= 37 then
      insert into public.business_report_events(organization_id, month, kind, step_day)
      values (rec.org, rec.month, 'late_notice_due', case when rec.day_number >= 46 then 46 else 37 end)
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_added := v_added + v_rows;
    end if;
  end loop;
  return v_added;
end $$;

create or replace function public.submit_business_month_report(p_organization_id uuid, p_month date) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_unanswered integer;
begin
  perform private.br_assert_business(p_organization_id);
  -- Waits for the clock, so no notice is recorded as the report is submitted.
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
  return now();
end $$;

create or replace function public.platform_business_report_queue()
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
    select s.id, s.public_name, q.month, q.opened_on, q.day_number, q.state
    from shops s cross join lateral private.br_report_rows(s.id, private.br_today()) q
  )
  select 'dispute'::text, p.id, p.public_name, p.month, l.redemption_id, l.answered_at, l.answer_note, l.is_late, 'open'::text
  from reports p cross join lateral private.br_lines(p.id, p.month) l
  where l.answer = 'disputed' and l.review_outcome is null and l.redemption_status <> 'reversed'
  union all
  select 'late_report', p.id, p.public_name, p.month, null::uuid,
         (p.opened_on + 46)::timestamp at time zone 'America/Detroit', null::text, false, 'late'
  from reports p where p.state = 'late' and p.day_number > 45
  order by 6, 2;
end $$;

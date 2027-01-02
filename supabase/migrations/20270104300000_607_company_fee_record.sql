-- #607: record the ShelterPawtners platform fee owed for each redeemed offer
-- (D-056, D-059). Owner approval to build recorded on #607.
--
--   * A confirmed redemption adds one charge. A reversed one adds a matching
--     credit. Rows are never changed or deleted.
--   * The amount comes from private.company_fee_rates at the time of the
--     redemption, so a later rate change does not rewrite earlier records.
--   * Demo redemptions and demo businesses are never charged.
--   * Nothing is invoiced or collected here, and earlier redemptions are not
--     backfilled.

create table private.company_fee_rates (
  id bigint generated always as identity primary key,
  amount_minor bigint not null check (amount_minor >= 0),
  starts_at timestamptz not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default now()
);
alter table private.company_fee_rates enable row level security;
revoke all on private.company_fee_rates from public, anon, authenticated;
create trigger company_fee_rates_append_only before update or delete on private.company_fee_rates
for each row execute function private.block_all_mutation();
comment on table private.company_fee_rates is
  'The rate with the latest starts_at not after the redemption applies. Add a row only with owner approval, citing it in reason. No API can write here.';

insert into private.company_fee_rates(amount_minor, starts_at, reason)
values (100, '-infinity', 'D-056: $1 platform fee per redeemed offer');

create table private.company_fee_entries (
  id uuid primary key default gen_random_uuid(),
  -- No foreign key: the fee record outlives the redemption row.
  redemption_id uuid not null,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entry_kind text not null check (entry_kind in ('charge', 'credit')),
  amount_minor bigint not null,
  currency_code text not null default 'USD' check (currency_code = 'USD'),
  -- The business terms this business had accepted by then, if any.
  terms_version text,
  effective_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (redemption_id, entry_kind),
  check ((entry_kind = 'charge' and amount_minor >= 0) or (entry_kind = 'credit' and amount_minor <= 0))
);
create index company_fee_entries_month_idx on private.company_fee_entries(effective_at, organization_id);
create index company_fee_entries_organization_idx on private.company_fee_entries(organization_id);
alter table private.company_fee_entries enable row level security;
revoke all on private.company_fee_entries from public, anon, authenticated;
create trigger company_fee_entries_append_only before update or delete on private.company_fee_entries
for each row execute function private.block_all_mutation();

create function private.record_company_fee() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op = 'INSERT' and new.status = 'confirmed' and not new.is_demo then
    insert into private.company_fee_entries(
      redemption_id, organization_id, entry_kind, amount_minor, terms_version, effective_at)
    select new.id, o.id, 'charge', rate.amount_minor,
      (select a.terms_version from private.organization_terms_acceptances a
       where a.organization_id = o.id and a.accepted_at <= coalesce(new.confirmed_at, now())
       order by a.accepted_at desc, a.terms_version desc limit 1),
      coalesce(new.confirmed_at, now())
    from public.organizations o
    cross join lateral (
      select r.amount_minor from private.company_fee_rates r
      where r.starts_at <= coalesce(new.confirmed_at, now())
      order by r.starts_at desc, r.id desc limit 1) rate
    where o.id = new.partner_organization_id and not o.is_demo
    on conflict (redemption_id, entry_kind) do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'confirmed' and new.status = 'reversed' then
    insert into private.company_fee_entries(
      redemption_id, organization_id, entry_kind, amount_minor, currency_code, terms_version, effective_at)
    select e.redemption_id, e.organization_id, 'credit', -e.amount_minor, e.currency_code, e.terms_version, now()
    from private.company_fee_entries e
    where e.redemption_id = new.id and e.entry_kind = 'charge'
    on conflict (redemption_id, entry_kind) do nothing;
  end if;
  return new;
end $$;
revoke all on function private.record_company_fee() from public, anon, authenticated;

create trigger redemptions_company_fee
after insert or update of status on public.redemptions
for each row execute function private.record_company_fee();

-- Per business for one Detroit month. A reversal is a credit in the month it
-- happens.
create function public.company_fee_report(p_month date)
returns table(
  organization_id uuid,
  business_name text,
  charge_count integer,
  charged_minor bigint,
  credit_count integer,
  credited_minor bigint,
  net_minor bigint
)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
declare
  v_starts timestamptz := date_trunc('month', p_month::timestamp) at time zone 'America/Detroit';
  v_ends timestamptz := (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'America/Detroit';
begin
  if not private.is_platform_admin() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return query
  select e.organization_id, o.public_name,
    (count(*) filter (where e.entry_kind = 'charge'))::integer,
    coalesce(sum(e.amount_minor) filter (where e.entry_kind = 'charge'), 0)::bigint,
    (count(*) filter (where e.entry_kind = 'credit'))::integer,
    coalesce(-sum(e.amount_minor) filter (where e.entry_kind = 'credit'), 0)::bigint,
    sum(e.amount_minor)::bigint
  from private.company_fee_entries e
  join public.organizations o on o.id = e.organization_id
  where e.effective_at >= v_starts and e.effective_at < v_ends
  group by e.organization_id, o.public_name
  order by o.public_name, e.organization_id;
end $$;
revoke all on function public.company_fee_report(date) from public, anon;
grant execute on function public.company_fee_report(date) to authenticated;

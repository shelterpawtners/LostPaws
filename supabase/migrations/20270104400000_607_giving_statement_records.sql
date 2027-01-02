-- #607: the facts a yearly giving statement needs, recorded from the start.
-- Owner direction (2027-01-02) recorded on #607: the data model is part of the
-- MVP; the reports follow. Nothing here issues, sends or shows a statement, and
-- no money moves.
--
--   1. The legal name and mailing address a business wants on its statements.
--   2. Names and the recipient's EIN as they stood when a payment was recorded.
--   3. Which pledges each payment covered, oldest first (the D-056 paid rule).
--   4. The yearly statement record and its steps, for either giving model.
--      No command writes statements yet.

-------------------------------------------------------------------------------
-- 1. Business statement details
-------------------------------------------------------------------------------
-- Kept apart from organizations, whose rows have a public read boundary.
create table public.business_statement_details (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  legal_name text not null check (length(btrim(legal_name)) between 2 and 200),
  address_line1 text not null check (length(btrim(address_line1)) between 2 and 200),
  address_line2 text check (address_line2 is null or length(btrim(address_line2)) between 1 and 200),
  city text not null check (length(btrim(city)) between 2 and 100),
  region text not null check (region ~ '^[A-Z]{2}$'),
  postal_code text not null check (postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
create index business_statement_details_updated_by_idx on public.business_statement_details(updated_by);
alter table public.business_statement_details enable row level security;
create policy business_statement_details_manager_read
on public.business_statement_details for select to authenticated
using (private.is_platform_admin() or private.can_manage_org(organization_id,array['owner','administrator']));
revoke all on public.business_statement_details from public,anon,authenticated;
grant select on public.business_statement_details to authenticated;
grant select,insert,update on public.business_statement_details to service_role;

create function private.set_business_statement_details(p_organization_id uuid,p_details jsonb)
returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_organization_id is null or not (private.is_platform_admin()
      or private.can_manage_org(p_organization_id,array['owner','administrator'])) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  insert into public.business_statement_details(
    organization_id,legal_name,address_line1,address_line2,city,region,postal_code,updated_by
  ) values(
    p_organization_id,btrim(p_details->>'legal_name'),btrim(p_details->>'address_line1'),
    nullif(btrim(p_details->>'address_line2'),''),btrim(p_details->>'city'),
    upper(btrim(p_details->>'region')),btrim(p_details->>'postal_code'),auth.uid()
  )
  on conflict (organization_id) do update set
    legal_name=excluded.legal_name,address_line1=excluded.address_line1,
    address_line2=excluded.address_line2,city=excluded.city,region=excluded.region,
    postal_code=excluded.postal_code,updated_by=excluded.updated_by,updated_at=now();
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'business_statement_details.set','organization',p_organization_id,'success','{}'::jsonb);
end $$;
revoke all on function private.set_business_statement_details(uuid,jsonb) from public,anon;
grant execute on function private.set_business_statement_details(uuid,jsonb) to authenticated;
create function public.set_business_statement_details(p_organization_id uuid,p_details jsonb)
returns void
language sql security invoker set search_path='' as $$
  select private.set_business_statement_details(p_organization_id,p_details)
$$;
revoke all on function public.set_business_statement_details(uuid,jsonb) from public,anon;
grant execute on function public.set_business_statement_details(uuid,jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 2. Who paid whom, as recorded then
-------------------------------------------------------------------------------
create table public.partner_giveback_payment_parties (
  payment_id uuid primary key references public.partner_giveback_payments(id),
  partner_organization_id uuid not null references public.organizations(id) on delete cascade,
  payer_name text not null,
  payer_legal_name text,
  recipient_name text,
  recipient_designation text,
  recipient_ein text,
  giving_provider_name text,
  captured_at timestamptz not null default now()
);
create index partner_giveback_payment_parties_org_idx
  on public.partner_giveback_payment_parties(partner_organization_id);

-------------------------------------------------------------------------------
-- 3. Which pledges a payment covered
-------------------------------------------------------------------------------
create table public.partner_giveback_payment_allocations (
  payment_id uuid not null references public.partner_giveback_payments(id),
  donation_intent_id uuid not null references public.donation_intents(id),
  partner_organization_id uuid not null references public.organizations(id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  -- True when earlier unused money (an overpayment, or a part-paid pledge that
  -- was then cancelled) covered the pledge, not this payment's own amount.
  from_credit boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (payment_id,donation_intent_id,from_credit)
);
create index partner_giveback_payment_allocations_intent_idx
  on public.partner_giveback_payment_allocations(donation_intent_id);
create index partner_giveback_payment_allocations_org_idx
  on public.partner_giveback_payment_allocations(partner_organization_id);
comment on table public.partner_giveback_payment_allocations is
  'Rows of a voided payment stay and are ignored. Tax-year totals come from payments, not from these rows.';

create function private.record_giveback_payment_facts(p_payment_id uuid)
returns void
language plpgsql security definer set search_path='' as $$
declare
  pay public.partner_giveback_payments;
  pledge record;
  money bigint;
  credit bigint;
  take bigint;
begin
  select * into strict pay from public.partner_giveback_payments where id=p_payment_id;

  insert into public.partner_giveback_payment_parties(
    payment_id,partner_organization_id,payer_name,payer_legal_name,
    recipient_name,recipient_designation,recipient_ein,giving_provider_name
  )
  select pay.id,o.id,o.public_name,coalesce(d.legal_name,o.legal_name),
    r.public_name,r.designation,r.ein,g.name
  from public.organizations o
  join public.donation_recipients r on r.id=pay.donation_recipient_id
  join public.giving_providers g on g.id=pay.giving_provider_id
  left join public.business_statement_details d on d.organization_id=o.id
  where o.id=pay.partner_organization_id;

  if pay.is_demo then return; end if;
  -- One payment at a time per business and recipient, so none covers a pledge twice.
  perform pg_advisory_xact_lock(hashtextextended(
    pay.partner_organization_id::text||pay.donation_recipient_id::text,0));

  -- Money from payments already recorded here that no live pledge is using.
  select greatest(0,
    coalesce((select sum(p.amount_minor) from public.partner_giveback_payments p
      where p.partner_organization_id=pay.partner_organization_id
        and p.donation_recipient_id=pay.donation_recipient_id and p.is_demo=false
        and p.id<>pay.id
        and exists(select 1 from public.partner_giveback_payment_parties q where q.payment_id=p.id)
        and private.giveback_payment_status(p.id) is distinct from 'voided'),0)
    - coalesce((select sum(a.amount_minor) from public.partner_giveback_payment_allocations a
      join public.partner_giveback_payments p on p.id=a.payment_id
      join public.donation_intents di on di.id=a.donation_intent_id
      where p.partner_organization_id=pay.partner_organization_id
        and p.donation_recipient_id=pay.donation_recipient_id
        and di.status<>'cancelled'
        and private.giveback_payment_status(p.id) is distinct from 'voided'),0))
  into credit;
  money:=pay.amount_minor;

  for pledge in
    select di.id,di.amount_minor-coalesce((
        select sum(a.amount_minor) from public.partner_giveback_payment_allocations a
        where a.donation_intent_id=di.id
          and private.giveback_payment_status(a.payment_id) is distinct from 'voided'),0) as owed
    from public.donation_intents di
    join public.partner_contribution_commitments c
      on c.id=di.commitment_id and c.partner_organization_id=di.partner_organization_id
    join public.economic_events e
      on e.id=di.economic_event_id and e.status='finalized' and e.event_type='donation_intent'
    where di.partner_organization_id=pay.partner_organization_id
      and di.recipient_id=pay.donation_recipient_id
      and di.is_demo=false and di.status<>'cancelled'
    order by e.effective_at,di.id
  loop
    exit when money<=0 and credit<=0;
    continue when pledge.owed<=0;
    take:=least(pledge.owed,credit);
    if take>0 then
      insert into public.partner_giveback_payment_allocations(
        payment_id,donation_intent_id,partner_organization_id,amount_minor,from_credit
      ) values(pay.id,pledge.id,pay.partner_organization_id,take,true);
      credit:=credit-take;
    end if;
    take:=least(pledge.owed-greatest(take,0),money);
    if take>0 then
      insert into public.partner_giveback_payment_allocations(
        payment_id,donation_intent_id,partner_organization_id,amount_minor
      ) values(pay.id,pledge.id,pay.partner_organization_id,take);
      money:=money-take;
    end if;
  end loop;
end $$;
revoke all on function private.record_giveback_payment_facts(uuid) from public,anon,authenticated;

create function private.giveback_payment_facts_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform private.record_giveback_payment_facts(new.id);
  return null;
end $$;
revoke all on function private.giveback_payment_facts_trigger() from public,anon,authenticated;
create trigger partner_giveback_payments_record_facts
after insert on public.partner_giveback_payments
for each row execute function private.giveback_payment_facts_trigger();

-- Payments recorded before this change, oldest first, with today's names.
do $$
declare p record;
begin
  for p in select id from public.partner_giveback_payments order by created_at,id loop
    perform private.record_giveback_payment_facts(p.id);
  end loop;
end $$;

-------------------------------------------------------------------------------
-- 4. Yearly statements
-------------------------------------------------------------------------------
create table public.partner_giving_statements (
  id uuid primary key default gen_random_uuid(),
  partner_organization_id uuid not null references public.organizations(id) on delete restrict,
  -- By the date paid, not the date pledged.
  tax_year integer not null check (tax_year between 2026 and 2100),
  -- 'business': the business gave (its own pledge). 'company': ShelterPawtners
  -- gave from its fee, and the business gets an impact summary only.
  donor text not null check (donor in ('business','company')),
  donation_recipient_id uuid not null references public.donation_recipients(id),
  version integer not null default 1 check (version > 0),
  total_minor bigint not null check (total_minor >= 0),
  currency_code text not null default 'USD' check (currency_code = 'USD'),
  -- The charity that legally received the money (it may pass it on).
  donee_legal_name text not null check (length(btrim(donee_legal_name)) between 2 and 200),
  donee_ein text check (donee_ein is null or donee_ein ~ '^[0-9]{2}-[0-9]{7}$'),
  -- Names, address, payments and pledges exactly as issued.
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  is_demo boolean not null default false,
  issued_by uuid references public.profiles(id),
  issued_at timestamptz not null default now(),
  unique (partner_organization_id,donation_recipient_id,tax_year,donor,version)
);
create index partner_giving_statements_recipient_idx on public.partner_giving_statements(donation_recipient_id);
create index partner_giving_statements_issued_by_idx on public.partner_giving_statements(issued_by);

create table public.partner_giving_statement_events (
  id bigint generated always as identity primary key,
  statement_id uuid not null references public.partner_giving_statements(id),
  event_type text not null check (event_type in ('confirmed_by_recipient','withdrawn')),
  evidence_reference text not null check (length(btrim(evidence_reference)) between 1 and 500),
  recorded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index partner_giving_statement_events_statement_idx
  on public.partner_giving_statement_events(statement_id,id desc);
create index partner_giving_statement_events_recorded_by_idx
  on public.partner_giving_statement_events(recorded_by);

create trigger partner_giveback_payment_parties_append_only
before update or delete on public.partner_giveback_payment_parties
for each row execute function private.block_all_mutation();
create trigger partner_giveback_payment_allocations_append_only
before update or delete on public.partner_giveback_payment_allocations
for each row execute function private.block_all_mutation();
create trigger partner_giving_statements_append_only
before update or delete on public.partner_giving_statements
for each row execute function private.block_all_mutation();
create trigger partner_giving_statement_events_append_only
before update or delete on public.partner_giving_statement_events
for each row execute function private.block_all_mutation();

alter table public.partner_giveback_payment_parties enable row level security;
alter table public.partner_giveback_payment_allocations enable row level security;
alter table public.partner_giving_statements enable row level security;
alter table public.partner_giving_statement_events enable row level security;

-- The same people who read a business's payments.
create policy partner_giveback_payment_parties_involved_read
on public.partner_giveback_payment_parties for select to authenticated
using (private.is_platform_admin() or private.can_manage_org(partner_organization_id,array['owner','administrator','publisher','member']));
create policy partner_giveback_payment_allocations_involved_read
on public.partner_giveback_payment_allocations for select to authenticated
using (private.is_platform_admin() or private.can_manage_org(partner_organization_id,array['owner','administrator','publisher','member']));
-- A statement can carry the mailing address, so owners and administrators only.
create policy partner_giving_statements_manager_read
on public.partner_giving_statements for select to authenticated
using (private.is_platform_admin() or private.can_manage_org(partner_organization_id,array['owner','administrator']));
create policy partner_giving_statement_events_manager_read
on public.partner_giving_statement_events for select to authenticated
using (exists(select 1 from public.partner_giving_statements s where s.id=statement_id
  and (private.is_platform_admin() or private.can_manage_org(s.partner_organization_id,array['owner','administrator']))));

revoke all on public.partner_giveback_payment_parties,public.partner_giveback_payment_allocations,
  public.partner_giving_statements,public.partner_giving_statement_events from public,anon,authenticated;
grant select on public.partner_giveback_payment_parties,public.partner_giveback_payment_allocations,
  public.partner_giving_statements,public.partner_giving_statement_events to authenticated;
grant select,insert on public.partner_giveback_payment_parties,public.partner_giveback_payment_allocations,
  public.partner_giving_statements,public.partner_giving_statement_events to service_role;

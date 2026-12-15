-- GB-1 (#581): Pawtner give-back pilot schema.
-- Owner decisions GB 1A-6A (2026-12-15):
--   1A Every.org by bank transfer; 2A monthly by the 10th, under $25 rolls to
--   quarter end; 3A fixed amount per redeemed reward with a Pawtner monthly cap;
--   4A only recipients that agreed in writing; 5A one exact disclosure;
--   6A attorney review before any fee.
-- This migration records pledges and payment evidence only. It moves no money,
-- integrates no payment provider, and ShelterPawtners never holds funds.
-- Additive: new columns, tables and functions. The only replaced function is the
-- Checkpoint 6 accrual, which keeps its behaviour and adds the cap, the optional
-- offer scope and the recipient-authorization check.
-- Money is integer minor units (USD cents). Months use America/Detroit.

-- 1. Agreed recipients (4A): reuse the Phase 1 donation_recipients table.
alter table public.donation_recipients
  add column if not exists public_name text
    check (public_name is null or length(btrim(public_name)) between 2 and 160),
  add column if not exists designation text
    check (designation is null or length(btrim(designation)) between 2 and 200),
  add column if not exists ein text
    check (ein is null or ein ~ '^[0-9]{2}-[0-9]{7}$'),
  add column if not exists authorization_reference text
    check (authorization_reference is null or length(btrim(authorization_reference)) between 1 and 500),
  add column if not exists authorized_at timestamptz,
  add column if not exists authorized_by uuid references public.profiles(id),
  add column if not exists ag_registration_checked_on date,
  add column if not exists ag_registration_reference text
    check (ag_registration_reference is null or length(btrim(ag_registration_reference)) between 1 and 500);
create index if not exists donation_recipients_authorized_by_idx on public.donation_recipients(authorized_by);
create index if not exists donation_recipients_provider_idx on public.donation_recipients(giving_provider_id);

-- A recipient may be named and chosen only when all of this holds.
create or replace function private.giveback_recipient_is_authorized(p_recipient_id uuid)
returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1
    from public.donation_recipients r
    join public.giving_providers p on p.id=r.giving_provider_id
    where r.id=p_recipient_id
      and r.eligibility_status='eligible'
      and r.is_demo=false
      and p.provider_type='every_org'
      and p.status<>'inactive'
      and r.public_name is not null
      and r.ein is not null
      and r.authorization_reference is not null
      and r.authorized_at is not null
      and r.ag_registration_checked_on is not null
  )
$$;
revoke all on function private.giveback_recipient_is_authorized(uuid) from public,anon,authenticated;

-- Platform admins record a recipient and its written authorization.
create or replace function private.record_giveback_recipient(p_recipient_id uuid,p_terms jsonb)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  provider uuid;
  rid uuid:=p_recipient_id;
  v_status text:=coalesce(nullif(p_terms->>'eligibility_status',''),'pending');
  authorized_ref text:=nullif(btrim(p_terms->>'authorization_reference'),'');
  existing public.donation_recipients;
begin
  if not private.is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
  if v_status not in ('pending','eligible','ineligible','suspended') then raise exception 'Unsupported recipient status'; end if;

  select id into provider from public.giving_providers
    where provider_type='every_org' and is_demo=false order by created_at,id limit 1;
  if provider is null then
    insert into public.giving_providers(provider_type,name,status)
    values('every_org','Every.org','planned') returning id into provider;
  end if;

  if rid is null then
    insert into public.donation_recipients(giving_provider_id,eligibility_status)
    values(provider,'pending') returning id into rid;
  else
    select * into existing from public.donation_recipients where id=rid for update;
    if existing.id is null then raise exception 'Recipient not found'; end if;
  end if;

  update public.donation_recipients set
    giving_provider_id=provider,
    organization_id=nullif(p_terms->>'organization_id','')::uuid,
    provider_recipient_id=nullif(btrim(p_terms->>'provider_recipient_id'),''),
    public_name=nullif(btrim(p_terms->>'public_name'),''),
    designation=nullif(btrim(p_terms->>'designation'),''),
    ein=nullif(btrim(p_terms->>'ein'),''),
    authorization_reference=authorized_ref,
    authorized_at=case when authorized_ref is null then null
      when authorized_ref is not distinct from existing.authorization_reference and p_terms->>'authorized_at' is null then existing.authorized_at
      else coalesce(nullif(p_terms->>'authorized_at','')::timestamptz,now()) end,
    authorized_by=case when authorized_ref is null then null
      when authorized_ref is not distinct from existing.authorization_reference then coalesce(existing.authorized_by,auth.uid())
      else auth.uid() end,
    ag_registration_checked_on=nullif(p_terms->>'ag_registration_checked_on','')::date,
    ag_registration_reference=nullif(btrim(p_terms->>'ag_registration_reference'),''),
    eligibility_status=v_status,
    eligibility_verified_at=case when v_status='eligible' then now() else eligibility_verified_at end,
    eligibility_verified_by=case when v_status='eligible' then auth.uid() else eligibility_verified_by end
  where id=rid;

  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'giveback_recipient.record','donation_recipient',rid,v_status,
    jsonb_build_object('authorized',private.giveback_recipient_is_authorized(rid),
      'authorization_reference',authorized_ref,
      'ag_registration_checked_on',p_terms->>'ag_registration_checked_on'));
  return rid;
end $$;
revoke all on function private.record_giveback_recipient(uuid,jsonb) from public,anon;
grant execute on function private.record_giveback_recipient(uuid,jsonb) to authenticated;
create function public.record_giveback_recipient(p_recipient_id uuid,p_terms jsonb)
returns uuid
language sql security invoker set search_path='' as $$
  select private.record_giveback_recipient(p_recipient_id,p_terms)
$$;
revoke all on function public.record_giveback_recipient(uuid,jsonb) from public,anon;
grant execute on function public.record_giveback_recipient(uuid,jsonb) to authenticated;

-- Pawtners choose only from authorized recipients. No default (4A).
create or replace function private.list_giveback_recipients()
returns table(id uuid,public_name text,designation text)
language sql stable security definer set search_path='' as $$
  select r.id,r.public_name,r.designation
  from public.donation_recipients r
  where private.giveback_recipient_is_authorized(r.id)
  order by r.public_name,r.id
$$;
revoke all on function private.list_giveback_recipients() from public,anon;
grant execute on function private.list_giveback_recipients() to authenticated;
create function public.list_giveback_recipients()
returns table(id uuid,public_name text,designation text)
language sql stable security invoker set search_path='' as $$
  select * from private.list_giveback_recipients()
$$;
revoke all on function public.list_giveback_recipients() from public,anon;
grant execute on function public.list_giveback_recipients() to authenticated;

-- 1b. Only the trusted accrual writes pledges. No client code inserts
-- donation_intents; the Phase 1 own_add policy let an organization admin forge
-- 'accrued' rows that would inflate pledges and use up a cap. Close it.
drop policy if exists donation_intents_own_add on public.donation_intents;
revoke insert,update,delete on public.donation_intents from anon,authenticated;
-- One pledge per accrual event, so a real event can never back a second row.
create unique index if not exists donation_intents_economic_event_unique
  on public.donation_intents(economic_event_id) where economic_event_id is not null;

-- 2. Give-back commitments (3A): fixed amount per redeemed reward with a cap.
alter table public.partner_contribution_commitments
  add column if not exists monthly_cap_minor bigint
    check (monthly_cap_minor is null or monthly_cap_minor > 0),
  add column if not exists donation_recipient_id uuid references public.donation_recipients(id),
  add column if not exists offer_id uuid references public.offers(id);
alter table public.partner_contribution_commitments
  add constraint partner_contribution_commitments_cap_fixed_only
  check (monthly_cap_minor is null or (commitment_kind='fixed_per_redemption' and monthly_cap_minor >= amount_minor));
alter table public.partner_contribution_commitments
  add constraint partner_contribution_commitments_giveback_shape
  check (donation_recipient_id is null or (
    commitment_kind='fixed_per_redemption' and monthly_cap_minor is not null
    and starts_at is not null and ends_at is not null and currency_code='USD'));
create index if not exists partner_contribution_commitments_recipient_idx
  on public.partner_contribution_commitments(donation_recipient_id);
create index if not exists partner_contribution_commitments_offer_idx
  on public.partner_contribution_commitments(offer_id);
-- One active give-back per offer and one business-wide. When both apply to a
-- reward, the offer-specific one wins (private.giveback_commitment_for), so a
-- reward accrues and discloses exactly one give-back.
create unique index if not exists partner_contribution_commitments_one_active_giveback
  on public.partner_contribution_commitments(partner_organization_id,coalesce(offer_id,'00000000-0000-0000-0000-000000000000'::uuid))
  where status='active' and donation_recipient_id is not null;

create or replace function private.create_partner_giveback_commitment(p_organization_id uuid,p_terms jsonb)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  amount bigint;
  cap bigint;
  recipient uuid:=nullif(p_terms->>'donation_recipient_id','')::uuid;
  offer uuid:=nullif(p_terms->>'offer_id','')::uuid;
  starts_on date:=nullif(p_terms->>'starts_on','')::date;
  ends_on date:=nullif(p_terms->>'ends_on','')::date;
  org public.organizations;
  recipient_org uuid;
  commitment_id uuid:=gen_random_uuid();
begin
  if not private.can_manage_org(p_organization_id,array['owner','administrator']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  -- Integer cents only: reject fractions and non-numeric text.
  if coalesce(p_terms->>'amount_minor','') !~ '^[0-9]{1,9}$' or coalesce(p_terms->>'monthly_cap_minor','') !~ '^[0-9]{1,9}$' then
    raise exception 'amount_minor and monthly_cap_minor must be whole cents';
  end if;
  amount:=(p_terms->>'amount_minor')::bigint;
  cap:=(p_terms->>'monthly_cap_minor')::bigint;
  if amount<1 or amount>100000 then raise exception 'amount_minor must be between 1 and 100000 cents'; end if;
  if cap<amount or cap>1000000 then raise exception 'monthly_cap_minor must be at least the amount and at most 1000000 cents'; end if;
  if coalesce(upper(p_terms->>'currency_code'),'USD')<>'USD' then raise exception 'Only USD is supported'; end if;
  if starts_on is null or ends_on is null or ends_on<starts_on then raise exception 'starts_on and ends_on are required, in order'; end if;
  if ends_on>starts_on+366 then raise exception 'A give-back runs for at most one year'; end if;

  select * into org from public.organizations where id=p_organization_id;
  if org.id is null or org.status<>'active' or org.organization_type_code in ('shelter','rescue') then
    raise exception 'An active Pawtner organization is required';
  end if;
  if recipient is null or not private.giveback_recipient_is_authorized(recipient) then
    raise exception 'Recipient has not authorized give-back gifts' using errcode='42501';
  end if;
  if offer is not null and not exists(select 1 from public.offers o where o.id=offer and o.organization_id=p_organization_id) then
    raise exception 'Offer does not belong to this organization' using errcode='42501';
  end if;
  select organization_id into recipient_org from public.donation_recipients where id=recipient;

  insert into public.partner_contribution_commitments(
    id,partner_organization_id,commitment_kind,designated_recipient_organization_id,donation_recipient_id,
    offer_id,amount_minor,monthly_cap_minor,currency_code,status,starts_at,ends_at,created_by,is_demo
  ) values(
    commitment_id,p_organization_id,'fixed_per_redemption',recipient_org,recipient,
    offer,amount,cap,'USD','draft',
    starts_on::timestamp at time zone 'America/Detroit',
    (ends_on+1)::timestamp at time zone 'America/Detroit',
    auth.uid(),org.is_demo
  );
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giveback_commitment.create','partner_contribution_commitment',commitment_id,'success',
    jsonb_build_object('partner_organization_id',p_organization_id,'donation_recipient_id',recipient,'offer_id',offer,
      'amount_minor',amount,'monthly_cap_minor',cap,'starts_on',starts_on,'ends_on',ends_on));
  return commitment_id;
end $$;
revoke all on function private.create_partner_giveback_commitment(uuid,jsonb) from public,anon;
grant execute on function private.create_partner_giveback_commitment(uuid,jsonb) to authenticated;
create function public.create_partner_giveback_commitment(p_organization_id uuid,p_terms jsonb)
returns uuid
language sql security invoker set search_path='' as $$
  select private.create_partner_giveback_commitment(p_organization_id,p_terms)
$$;
revoke all on function public.create_partner_giveback_commitment(uuid,jsonb) from public,anon;
grant execute on function public.create_partner_giveback_commitment(uuid,jsonb) to authenticated;

-- The one give-back that applies to a reward: offer-specific before business-wide,
-- active, in date, recipient still authorized.
create or replace function private.giveback_commitment_for(p_partner uuid,p_offer uuid,p_at timestamptz)
returns uuid
language sql stable security definer set search_path='' as $$
  select c.id
  from public.partner_contribution_commitments c
  where c.partner_organization_id=p_partner
    and c.donation_recipient_id is not null
    and c.status='active' and c.is_demo=false
    and c.starts_at<=p_at and c.ends_at>p_at
    and (c.offer_id=p_offer or c.offer_id is null)
    and private.giveback_recipient_is_authorized(c.donation_recipient_id)
  order by (c.offer_id is null),c.created_at desc,c.id
  limit 1
$$;
revoke all on function private.giveback_commitment_for(uuid,uuid,timestamptz) from public,anon,authenticated;

-- 3. Accrual with the monthly cap. Same contract as Checkpoint 6, plus:
--    * the commitment row is locked, so concurrent redemptions cannot overshoot;
--    * a cap clamps the accrual to what is left this Detroit month (the last one
--      may be partial; nothing accrues once the cap is reached), so a month's
--      statement never exceeds the cap;
--    * an offer-scoped commitment accrues only for that offer;
--    * a give-back accrues only while its recipient stays authorized, and only
--      the one give-back chosen by private.giveback_commitment_for accrues.
create or replace function private.accrue_partner_redemption_contributions(p_redemption_id uuid)
returns void
language plpgsql security definer set search_path='' as $$
declare
  r public.redemptions;
  c public.partner_contribution_commitments;
  amount bigint;
  used bigint;
  effective timestamptz;
  month_start timestamp;
  event_id uuid;
begin
  select rr.* into r
  from public.redemptions rr
  join public.organizations o on o.id=rr.partner_organization_id
  where rr.id=p_redemption_id
    and rr.status='confirmed'
    and rr.is_demo=false
    and o.is_demo=false;
  if r.id is null then return; end if;
  effective:=coalesce(r.confirmed_at,now());
  month_start:=date_trunc('month',effective at time zone 'America/Detroit');

  for c in
    select *
    from public.partner_contribution_commitments pc
    where pc.partner_organization_id=r.partner_organization_id
      and pc.status='active'
      and pc.is_demo=false
      and pc.commitment_kind in ('fixed_per_redemption','percent_of_paid_amount')
      and (pc.starts_at is null or pc.starts_at<=effective)
      and (pc.ends_at is null or pc.ends_at>effective)
      and (pc.offer_id is null or pc.offer_id=r.offer_id)
    order by pc.created_at,pc.id
    for update of pc
  loop
    if c.donation_recipient_id is not null
      and c.id is distinct from private.giveback_commitment_for(r.partner_organization_id,r.offer_id,effective) then
      continue;
    end if;

    if c.commitment_kind='fixed_per_redemption' then
      amount:=c.amount_minor;
    elsif r.paid_amount_minor is not null then
      amount:=floor((r.paid_amount_minor::numeric*c.percentage_bps::numeric)/10000)::bigint;
    else
      amount:=null;
    end if;

    if c.monthly_cap_minor is not null and coalesce(amount,0)>0 then
      select coalesce(sum(di.amount_minor),0) into used
      from public.donation_intents di
      join public.economic_events e on e.id=di.economic_event_id
        and e.status='finalized' and e.event_type='donation_intent'
        and e.source_type='partner_contribution_commitment' and e.source_id=c.id
      where di.commitment_id=c.id
        and di.partner_organization_id=c.partner_organization_id
        and e.effective_at at time zone 'America/Detroit'>=month_start
        and e.effective_at at time zone 'America/Detroit'<month_start+interval '1 month'
        -- A reversal in the same month frees headroom; a later one is a credit in
        -- its own month and never reopens a closed month's cap.
        and not exists(
          select 1 from public.economic_events rv
          where rv.event_type='reversal' and rv.source_type='donation_intent'
            and rv.source_id=di.id and rv.status='finalized'
            and rv.effective_at at time zone 'America/Detroit'<month_start+interval '1 month'
        );
      amount:=least(amount,greatest(c.monthly_cap_minor-used,0));
    end if;

    if coalesce(amount,0)>0 and not exists(
      select 1 from public.donation_intents di
      where di.commitment_id=c.id and di.redemption_id=r.id
    ) then
      event_id:=gen_random_uuid();
      insert into public.economic_events(
        id,event_type,source_type,source_id,status,effective_at,finalized_at,created_by,is_demo,metadata
      ) values(
        event_id,'donation_intent','partner_contribution_commitment',c.id,'finalized',
        effective,now(),r.confirmed_by,false,
        jsonb_build_object(
          'redemption_id',r.id,
          'partner_organization_id',r.partner_organization_id,
          'commitment_id',c.id,
          'designated_recipient_organization_id',c.designated_recipient_organization_id,
          'donation_recipient_id',c.donation_recipient_id,
          'monthly_cap_minor',c.monthly_cap_minor
        )
      );
      insert into public.economic_event_lines(
        economic_event_id,line_type,account_reference,amount_minor,currency_code
      ) values(event_id,'partner_contribution_accrual',r.partner_organization_id::text,amount,c.currency_code);
      insert into public.donation_intents(
        partner_organization_id,recipient_id,source_type,source_id,amount_minor,currency_code,status,is_demo,
        commitment_id,designated_recipient_organization_id,redemption_id,economic_event_id
      ) values(
        r.partner_organization_id,c.donation_recipient_id,'redemption',r.id,amount,c.currency_code,'accrued',false,
        c.id,c.designated_recipient_organization_id,r.id,event_id
      );
      insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
      values(r.confirmed_by,'partner_contribution.accrue','redemption',r.id,'success',
        jsonb_build_object('commitment_id',c.id,'amount_minor',amount,'currency_code',c.currency_code));
    end if;
  end loop;
end $$;
revoke all on function private.accrue_partner_redemption_contributions(uuid) from public,anon,authenticated;

-- 4. Status ladder (5A): Pledged (the accrual) -> Paid to Every.org ->
--    Granted -> Confirmed by the recipient. Append-only; never edited.
create table public.partner_giveback_payments (
  id uuid primary key default gen_random_uuid(),
  partner_organization_id uuid not null references public.organizations(id) on delete cascade,
  donation_recipient_id uuid not null references public.donation_recipients(id),
  giving_provider_id uuid not null references public.giving_providers(id),
  statement_month date not null check (extract(day from statement_month)=1),
  amount_minor bigint not null check (amount_minor > 0),
  currency_code char(3) not null default 'USD' check (currency_code='USD'),
  payment_method text not null default 'bank_transfer' check (payment_method='bank_transfer'),
  paid_on date not null,
  evidence_reference text not null check (length(btrim(evidence_reference)) between 1 and 500),
  submitted_by uuid not null references public.profiles(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.partner_giveback_payment_events (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.partner_giveback_payments(id),
  event_type text not null check (event_type in ('paid_to_giving_partner','granted','confirmed_by_recipient','voided')),
  note text check (note is null or length(note)<=1000),
  evidence_reference text check (evidence_reference is null or length(btrim(evidence_reference)) between 1 and 500),
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index partner_giveback_payments_org_month_idx
  on public.partner_giveback_payments(partner_organization_id,statement_month,donation_recipient_id);
create index partner_giveback_payments_recipient_idx on public.partner_giveback_payments(donation_recipient_id);
create index partner_giveback_payments_provider_idx on public.partner_giveback_payments(giving_provider_id);
create index partner_giveback_payments_submitted_by_idx on public.partner_giveback_payments(submitted_by);
create index partner_giveback_payment_events_payment_idx on public.partner_giveback_payment_events(payment_id,id desc);
create index partner_giveback_payment_events_recorded_by_idx on public.partner_giveback_payment_events(recorded_by);

create trigger partner_giveback_payments_append_only
before update or delete on public.partner_giveback_payments
for each row execute function private.block_all_mutation();
create trigger partner_giveback_payment_events_append_only
before update or delete on public.partner_giveback_payment_events
for each row execute function private.block_all_mutation();

alter table public.partner_giveback_payments enable row level security;
alter table public.partner_giveback_payment_events enable row level security;
create policy partner_giveback_payments_involved_read
on public.partner_giveback_payments for select to authenticated
using (private.is_platform_admin() or private.can_manage_org(partner_organization_id,array['owner','administrator','publisher','member']));
create policy partner_giveback_payment_events_involved_read
on public.partner_giveback_payment_events for select to authenticated
using (
  private.is_platform_admin()
  or exists(
    select 1 from public.partner_giveback_payments p
    where p.id=payment_id
      and private.can_manage_org(p.partner_organization_id,array['owner','administrator','publisher','member'])
  )
);
revoke all on public.partner_giveback_payments,public.partner_giveback_payment_events from anon,authenticated;
grant select on public.partner_giveback_payments,public.partner_giveback_payment_events to authenticated;
grant select,insert on public.partner_giveback_payments,public.partner_giveback_payment_events to service_role;

create or replace function private.giveback_payment_status(p_payment_id uuid)
returns text
language sql stable security definer set search_path='' as $$
  select e.event_type from public.partner_giveback_payment_events e
  where e.payment_id=p_payment_id order by e.id desc limit 1
$$;
revoke all on function private.giveback_payment_status(uuid) from public,anon,authenticated;

-- A Pawtner records its own bank transfer to Every.org ("Mark as paid").
create or replace function private.record_giveback_payment(p_organization_id uuid,p_payment jsonb)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  recipient uuid:=nullif(p_payment->>'donation_recipient_id','')::uuid;
  v_month date:=nullif(p_payment->>'statement_month','')::date;
  paid date:=nullif(p_payment->>'paid_on','')::date;
  ref text:=nullif(btrim(p_payment->>'evidence_reference'),'');
  amount bigint;
  provider uuid;
  org_demo boolean;
  payment_id uuid:=gen_random_uuid();
begin
  if not private.can_manage_org(p_organization_id,array['owner','administrator']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if coalesce(p_payment->>'amount_minor','') !~ '^[0-9]{1,9}$' then raise exception 'amount_minor must be whole cents'; end if;
  amount:=(p_payment->>'amount_minor')::bigint;
  if amount<1 then raise exception 'Positive amount_minor is required'; end if;
  if v_month is null or extract(day from v_month)<>1 then raise exception 'statement_month must be the first day of a month'; end if;
  if v_month>date_trunc('month',now() at time zone 'America/Detroit')::date then raise exception 'statement_month cannot be in the future'; end if;
  if paid is null or paid>(now() at time zone 'America/Detroit')::date then raise exception 'paid_on must be today or earlier'; end if;
  if ref is null then raise exception 'evidence_reference is required'; end if;
  if recipient is null or not exists(
    select 1 from public.partner_contribution_commitments c
    where c.partner_organization_id=p_organization_id and c.donation_recipient_id=recipient
      and c.status in ('active','paused','ended')
  ) then raise exception 'No give-back to this recipient' using errcode='42501'; end if;

  select giving_provider_id into provider from public.donation_recipients where id=recipient;
  select is_demo into org_demo from public.organizations where id=p_organization_id;
  insert into public.partner_giveback_payments(
    id,partner_organization_id,donation_recipient_id,giving_provider_id,statement_month,
    amount_minor,paid_on,evidence_reference,submitted_by,is_demo
  ) values(payment_id,p_organization_id,recipient,provider,v_month,amount,paid,ref,auth.uid(),coalesce(org_demo,false));
  insert into public.partner_giveback_payment_events(payment_id,event_type,evidence_reference,recorded_by)
  values(payment_id,'paid_to_giving_partner',ref,auth.uid());
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giveback_payment.record','partner_giveback_payment',payment_id,'paid_to_giving_partner',
    jsonb_build_object('partner_organization_id',p_organization_id,'donation_recipient_id',recipient,
      'statement_month',v_month,'amount_minor',amount));
  return payment_id;
end $$;
revoke all on function private.record_giveback_payment(uuid,jsonb) from public,anon;
grant execute on function private.record_giveback_payment(uuid,jsonb) to authenticated;
create function public.record_giveback_payment(p_organization_id uuid,p_payment jsonb)
returns uuid
language sql security invoker set search_path='' as $$
  select private.record_giveback_payment(p_organization_id,p_payment)
$$;
revoke all on function public.record_giveback_payment(uuid,jsonb) from public,anon;
grant execute on function public.record_giveback_payment(uuid,jsonb) to authenticated;

-- A platform admin appends the next step (v1 is admin-assisted, per GB-3).
create or replace function private.advance_giveback_payment(p_payment_id uuid,p_event text,p_note text,p_evidence_reference text default null)
returns bigint
language plpgsql security definer set search_path='' as $$
declare
  current_status text;
  ref text:=nullif(btrim(p_evidence_reference),'');
  event_id bigint;
begin
  if not private.is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
  perform 1 from public.partner_giveback_payments where id=p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if nullif(btrim(p_note),'') is null then raise exception 'A note is required'; end if;
  current_status:=private.giveback_payment_status(p_payment_id);
  if current_status='voided' then raise exception 'A voided payment cannot change';
  elsif current_status='confirmed_by_recipient' then raise exception 'A confirmed gift is final';
  elsif p_event='granted' and current_status<>'paid_to_giving_partner' then raise exception 'Granted follows Paid to Every.org';
  elsif p_event='confirmed_by_recipient' and current_status<>'granted' then raise exception 'Confirmed follows Granted';
  elsif p_event not in ('granted','confirmed_by_recipient','voided') then raise exception 'Unsupported payment step';
  end if;
  if p_event in ('granted','confirmed_by_recipient') and ref is null then raise exception 'evidence_reference is required'; end if;

  insert into public.partner_giveback_payment_events(payment_id,event_type,note,evidence_reference,recorded_by)
  values(p_payment_id,p_event,btrim(p_note),ref,auth.uid()) returning id into event_id;
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giveback_payment.'||p_event,'partner_giveback_payment',p_payment_id,p_event,
    jsonb_build_object('previous',current_status,'note',btrim(p_note)));
  return event_id;
end $$;
revoke all on function private.advance_giveback_payment(uuid,text,text,text) from public,anon;
grant execute on function private.advance_giveback_payment(uuid,text,text,text) to authenticated;
create function public.advance_giveback_payment(p_payment_id uuid,p_event text,p_note text,p_evidence_reference text default null)
returns bigint
language sql security invoker set search_path='' as $$
  select private.advance_giveback_payment(p_payment_id,p_event,p_note,p_evidence_reference)
$$;
revoke all on function public.advance_giveback_payment(uuid,text,text,text) from public,anon;
grant execute on function public.advance_giveback_payment(uuid,text,text,text) to authenticated;


-- 5. Read models, built on the append-only ledger: each pledge counts in the
-- Detroit month it accrued and each reversal counts, negative, in the month it
-- happened. Closed statements never change; a later reversal is a credit.
-- "Pledged is not given": only recipient-confirmed payments count as given.
create or replace function private.giveback_ledger(p_organization_id uuid)
returns table(partner_organization_id uuid,donation_recipient_id uuid,ledger_month date,amount_minor bigint)
language sql stable security definer set search_path='' as $$
  select di.partner_organization_id,c.donation_recipient_id,
    date_trunc('month',e.effective_at at time zone 'America/Detroit')::date,di.amount_minor
  from public.donation_intents di
  join public.partner_contribution_commitments c
    on c.id=di.commitment_id and c.partner_organization_id=di.partner_organization_id
  join public.economic_events e
    on e.id=di.economic_event_id and e.status='finalized' and e.event_type='donation_intent'
   and e.source_type='partner_contribution_commitment' and e.source_id=c.id
  where c.donation_recipient_id is not null and di.is_demo=false
    and (p_organization_id is null or di.partner_organization_id=p_organization_id)
  union all
  select di.partner_organization_id,c.donation_recipient_id,
    date_trunc('month',rv.effective_at at time zone 'America/Detroit')::date,-di.amount_minor
  from public.donation_intents di
  join public.partner_contribution_commitments c
    on c.id=di.commitment_id and c.partner_organization_id=di.partner_organization_id
  join public.economic_events e
    on e.id=di.economic_event_id and e.status='finalized' and e.event_type='donation_intent'
   and e.source_type='partner_contribution_commitment' and e.source_id=c.id
  join public.economic_events rv
    on rv.event_type='reversal' and rv.status='finalized' and rv.source_type='donation_intent'
   and rv.source_id=di.id and rv.reverses_event_id=e.id
  where c.donation_recipient_id is not null and di.is_demo=false
    and (p_organization_id is null or di.partner_organization_id=p_organization_id)
$$;
revoke all on function private.giveback_ledger(uuid) from public,anon,authenticated;

create or replace function private.partner_giveback_totals(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if not private.can_manage_org(p_organization_id,array['owner','administrator','publisher','member']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  with payments as (
    select p.amount_minor,private.giveback_payment_status(p.id) status
    from public.partner_giveback_payments p
    where p.partner_organization_id=p_organization_id and p.is_demo=false
  )
  select jsonb_build_object(
    'currency_code','USD',
    'pledged_minor',coalesce((select sum(amount_minor) from private.giveback_ledger(p_organization_id)),0)::bigint,
    'paid_to_giving_partner_minor',coalesce((select sum(amount_minor) from payments where status in ('paid_to_giving_partner','granted','confirmed_by_recipient')),0)::bigint,
    'confirmed_minor',coalesce((select sum(amount_minor) from payments where status='confirmed_by_recipient'),0)::bigint
  ) into result;
  return result;
end $$;
revoke all on function private.partner_giveback_totals(uuid) from public,anon;
grant execute on function private.partner_giveback_totals(uuid) to authenticated;
create function public.partner_giveback_totals(p_organization_id uuid)
returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.partner_giveback_totals(p_organization_id)
$$;
revoke all on function public.partner_giveback_totals(uuid) from public,anon;
grant execute on function public.partner_giveback_totals(uuid) to authenticated;

-- Monthly statement (2A), per Pawtner x recipient, walking month by month from the
-- first ledger month: a statement of $25 (2500 cents) or more is due by the 10th
-- of the next month; a positive amount in a quarter-end month is due whatever its
-- size; a smaller positive amount rolls forward; a net credit carries forward.
-- outstanding_minor = everything that has fallen due so far minus every
-- non-voided payment recorded for a statement month up to this one.
create or replace function private.giveback_statement_rows(p_month date,p_organization_id uuid)
returns table(
  partner_organization_id uuid,partner_name text,donation_recipient_id uuid,recipient_name text,
  recipient_designation text,statement_month date,accrued_minor bigint,carried_in_minor bigint,
  statement_minor bigint,settlement_status text,due_on date,paid_minor bigint,outstanding_minor bigint,
  currency_code text
)
language plpgsql stable security definer set search_path='' as $$
declare
  v_month date:=date_trunc('month',p_month::timestamp)::date;
  pair record;
  mrow record;
  carry bigint;
  total bigint;
  accrued bigint;
  carried bigint;
  due_total bigint;
  is_due boolean;
  quarter_end boolean;
  paid_through bigint;
begin
  if p_month is null then raise exception 'p_month is required'; end if;
  for pair in
    select l.partner_organization_id org_id,l.donation_recipient_id recipient_id,min(l.ledger_month) first_month
    from private.giveback_ledger(p_organization_id) l
    where l.ledger_month<=v_month
    group by 1,2
    order by 1,2
  loop
    carry:=0; due_total:=0;
    for mrow in
      select g::date m,coalesce(sum(l.amount_minor),0)::bigint amount
      from generate_series(pair.first_month::timestamp,v_month::timestamp,interval '1 month') g
      left join private.giveback_ledger(pair.org_id) l
        on l.donation_recipient_id=pair.recipient_id and l.ledger_month=g::date
      group by g order by g
    loop
      accrued:=mrow.amount;
      carried:=carry;
      total:=carry+accrued;
      quarter_end:=extract(month from mrow.m)::int in (3,6,9,12);
      is_due:=total>=2500 or (quarter_end and total>0);
      if is_due then due_total:=due_total+total; carry:=0; else carry:=total; end if;
    end loop;

    select coalesce(sum(p.amount_minor),0)::bigint into paid_through
    from public.partner_giveback_payments p
    where p.partner_organization_id=pair.org_id and p.donation_recipient_id=pair.recipient_id
      and p.statement_month<=v_month and p.is_demo=false
      and private.giveback_payment_status(p.id)<>'voided';
    select coalesce(sum(p.amount_minor),0)::bigint into paid_minor
    from public.partner_giveback_payments p
    where p.partner_organization_id=pair.org_id and p.donation_recipient_id=pair.recipient_id
      and p.statement_month=v_month and p.is_demo=false
      and private.giveback_payment_status(p.id)<>'voided';

    if total<>0 or accrued<>0 or due_total-paid_through<>0 then
      partner_organization_id:=pair.org_id;
      donation_recipient_id:=pair.recipient_id;
      select o.public_name into partner_name from public.organizations o where o.id=pair.org_id;
      select r.public_name,r.designation into recipient_name,recipient_designation
        from public.donation_recipients r where r.id=pair.recipient_id;
      statement_month:=v_month;
      accrued_minor:=accrued;
      carried_in_minor:=carried;
      statement_minor:=total;
      if is_due then
        settlement_status:='due';
        due_on:=(v_month+interval '1 month')::date+9;
      elsif total>0 then
        settlement_status:='rolled_to_quarter_end';
        due_on:=(date_trunc('quarter',v_month::timestamp)+interval '3 months')::date+9;
      elsif total<0 then
        settlement_status:='credit_carried_forward';
        due_on:=null;
      else
        settlement_status:='nothing_due';
        due_on:=null;
      end if;
      outstanding_minor:=due_total-paid_through;
      currency_code:='USD';
      return next;
    end if;
  end loop;
end $$;
revoke all on function private.giveback_statement_rows(date,uuid) from public,anon,authenticated;

-- Admin export for Every.org bank transfers (all Pawtners).
create or replace function private.giveback_settlement_report(p_month date)
returns table(
  partner_organization_id uuid,partner_name text,donation_recipient_id uuid,recipient_name text,
  recipient_designation text,statement_month date,accrued_minor bigint,carried_in_minor bigint,
  statement_minor bigint,settlement_status text,due_on date,paid_minor bigint,outstanding_minor bigint,
  currency_code text
)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
  return query select * from private.giveback_statement_rows(p_month,null);
end $$;
revoke all on function private.giveback_settlement_report(date) from public,anon;
grant execute on function private.giveback_settlement_report(date) to authenticated;
create function public.giveback_settlement_report(p_month date)
returns table(
  partner_organization_id uuid,partner_name text,donation_recipient_id uuid,recipient_name text,
  recipient_designation text,statement_month date,accrued_minor bigint,carried_in_minor bigint,
  statement_minor bigint,settlement_status text,due_on date,paid_minor bigint,outstanding_minor bigint,
  currency_code text
)
language sql stable security invoker set search_path='' as $$
  select * from private.giveback_settlement_report(p_month)
$$;
revoke all on function public.giveback_settlement_report(date) from public,anon;
grant execute on function public.giveback_settlement_report(date) to authenticated;

-- A Pawtner's own statement.
create or replace function private.partner_giveback_statement(p_organization_id uuid,p_month date)
returns table(
  partner_organization_id uuid,partner_name text,donation_recipient_id uuid,recipient_name text,
  recipient_designation text,statement_month date,accrued_minor bigint,carried_in_minor bigint,
  statement_minor bigint,settlement_status text,due_on date,paid_minor bigint,outstanding_minor bigint,
  currency_code text
)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_organization_id is null or not private.can_manage_org(p_organization_id,array['owner','administrator','publisher','member']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  return query select * from private.giveback_statement_rows(p_month,p_organization_id);
end $$;
revoke all on function private.partner_giveback_statement(uuid,date) from public,anon;
grant execute on function private.partner_giveback_statement(uuid,date) to authenticated;
create function public.partner_giveback_statement(p_organization_id uuid,p_month date)
returns table(
  partner_organization_id uuid,partner_name text,donation_recipient_id uuid,recipient_name text,
  recipient_designation text,statement_month date,accrued_minor bigint,carried_in_minor bigint,
  statement_minor bigint,settlement_status text,due_on date,paid_minor bigint,outstanding_minor bigint,
  currency_code text
)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_giveback_statement(p_organization_id,p_month)
$$;
revoke all on function public.partner_giveback_statement(uuid,date) from public,anon;
grant execute on function public.partner_giveback_statement(uuid,date) to authenticated;

-- 6. Public disclosure facts for one live offer (5A): the single give-back that
-- applies now, from an active business, with an authorized recipient. The UI still
-- gates on the default-off givingCommitmentsEnabled flag. Anonymous visitors have
-- no usage on the private schema, so this narrowly filtered read is a public
-- SECURITY DEFINER like public_partner_directory.
create or replace function public.public_offer_giveback(p_offer_id uuid)
returns table(
  partner_name text,amount_minor bigint,monthly_cap_minor bigint,currency_code text,
  starts_on date,ends_on date,recipient_name text,recipient_designation text,giving_partner_name text
)
language sql stable security definer set search_path='' as $$
  select o.public_name,c.amount_minor,c.monthly_cap_minor,c.currency_code::text,
    (c.starts_at at time zone 'America/Detroit')::date,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    r.public_name,r.designation,p.name
  from public.offers f
  join public.organizations o on o.id=f.organization_id and o.status='active' and o.is_demo=false
  join public.partner_contribution_commitments c
    on c.id=private.giveback_commitment_for(f.organization_id,f.id,now())
  join public.donation_recipients r on r.id=c.donation_recipient_id
  join public.giving_providers p on p.id=r.giving_provider_id
  where f.id=p_offer_id and f.status='active'
    and (f.expires_at is null or f.expires_at>now())
$$;
revoke all on function public.public_offer_giveback(uuid) from public;
grant execute on function public.public_offer_giveback(uuid) to anon,authenticated;

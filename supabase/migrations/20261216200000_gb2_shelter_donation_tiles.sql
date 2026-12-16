-- GB-2 (#583, owner approval 2026-12-16): the "Shelter donation" step.
-- A business enters a typical sale once and picks a percentage tile. The pledge
-- is still the GB-1 fixed_per_redemption amount in whole cents, so nothing is
-- entered at the counter and no per-sale basis is computed. Owner decision
-- 2026-12-16: a pledge is 2% to 100% (a full match) of the typical sale. The percentage and
-- the typical sale are kept for display only. Nothing here moves money.

-- 1. Display-only basis, both or neither, and consistent with the amount
-- (amount = typical sale x percent, rounded half up to the cent).
alter table public.partner_contribution_commitments
  add column if not exists pledge_percent_bps integer
    check (pledge_percent_bps is null or pledge_percent_bps between 200 and 10000),
  add column if not exists typical_sale_minor bigint
    check (typical_sale_minor is null or typical_sale_minor between 100 and 1000000);
alter table public.partner_contribution_commitments
  add constraint partner_contribution_commitments_pledge_basis
  check (
    (pledge_percent_bps is null and typical_sale_minor is null)
    or (
      pledge_percent_bps is not null and typical_sale_minor is not null
      and commitment_kind='fixed_per_redemption'
      and donation_recipient_id is not null
      and amount_minor=(typical_sale_minor*pledge_percent_bps+5000)/10000
    )
  );

-- 2. Create a give-back, optionally with its percentage basis. Same rules as
-- GB-1 (owner/administrator, whole cents, cap >= amount, at most one year,
-- authorized recipient, own offer), plus the basis check above.
create or replace function private.create_partner_giveback_commitment(p_organization_id uuid,p_terms jsonb)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  amount bigint;
  cap bigint;
  pct integer;
  typical bigint;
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

  -- Optional percentage basis (display only): both or neither, whole numbers.
  if (p_terms ? 'pledge_percent_bps') or (p_terms ? 'typical_sale_minor') then
    if coalesce(p_terms->>'pledge_percent_bps','') !~ '^[0-9]{1,5}$' or coalesce(p_terms->>'typical_sale_minor','') !~ '^[0-9]{1,9}$' then
      raise exception 'pledge_percent_bps and typical_sale_minor must be given together as whole numbers';
    end if;
    pct:=(p_terms->>'pledge_percent_bps')::integer;
    typical:=(p_terms->>'typical_sale_minor')::bigint;
    if pct<200 or pct>10000 then raise exception 'pledge_percent_bps must be between 200 and 10000'; end if;
    if typical<100 or typical>1000000 then raise exception 'typical_sale_minor must be between 100 and 1000000 cents'; end if;
    if amount<>(typical*pct+5000)/10000 then
      raise exception 'amount_minor must equal the typical sale times the percentage, to the cent';
    end if;
  end if;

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
    offer_id,amount_minor,monthly_cap_minor,pledge_percent_bps,typical_sale_minor,currency_code,status,starts_at,ends_at,created_by,is_demo
  ) values(
    commitment_id,p_organization_id,'fixed_per_redemption',recipient_org,recipient,
    offer,amount,cap,pct,typical,'USD','draft',
    starts_on::timestamp at time zone 'America/Detroit',
    (ends_on+1)::timestamp at time zone 'America/Detroit',
    auth.uid(),org.is_demo
  );
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giveback_commitment.create','partner_contribution_commitment',commitment_id,'success',
    jsonb_build_object('partner_organization_id',p_organization_id,'donation_recipient_id',recipient,'offer_id',offer,
      'amount_minor',amount,'monthly_cap_minor',cap,'starts_on',starts_on,'ends_on',ends_on,
      'pledge_percent_bps',pct,'typical_sale_minor',typical));
  return commitment_id;
end $$;
revoke all on function private.create_partner_giveback_commitment(uuid,jsonb) from public,anon;
grant execute on function private.create_partner_giveback_commitment(uuid,jsonb) to authenticated;

-- 3. Which of these public offers give back now (badge and disclosed placement).
-- Same filter as public_offer_giveback: one live, non-demo offer from an active
-- business whose single applicable give-back has an authorized recipient.
create or replace function public.public_giving_back_offer_ids(p_offer_ids uuid[])
returns table(offer_id uuid)
language sql stable security definer set search_path='' as $$
  select f.id
  from public.offers f
  join public.organizations o on o.id=f.organization_id and o.status='active' and o.is_demo=false
  where f.id=any(p_offer_ids[1:500])
    and f.status='active'
    and (f.expires_at is null or f.expires_at>now())
    and private.giveback_commitment_for(f.organization_id,f.id,now()) is not null
$$;
revoke all on function public.public_giving_back_offer_ids(uuid[]) from public;
grant execute on function public.public_giving_back_offer_ids(uuid[]) to anon,authenticated;

-- 4. A Pawtner's own active, unexpired pledges with Detroit-calendar dates and
-- days left, for the business view and the in-app "ending soon" notice.
create or replace function private.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text
)
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.can_manage_org(p_organization_id,array['owner','administrator','publisher','member']) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  return query
  select c.id,c.offer_id,
    (select v.title from public.offer_versions v
      where v.offer_id=c.offer_id and v.status<>'draft' order by v.version_number desc limit 1),
    c.amount_minor,c.monthly_cap_minor,c.pledge_percent_bps,c.typical_sale_minor,
    (c.starts_at at time zone 'America/Detroit')::date,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    (((c.ends_at at time zone 'America/Detroit')::date-1)-(now() at time zone 'America/Detroit')::date)::integer,
    coalesce(r.public_name,'the rescue')
  from public.partner_contribution_commitments c
  join public.donation_recipients r on r.id=c.donation_recipient_id
  where c.partner_organization_id=p_organization_id
    and c.status='active'
    and c.ends_at>now()
  order by c.ends_at,c.id;
end $$;
revoke all on function private.partner_giveback_pledges(uuid) from public,anon;
grant execute on function private.partner_giveback_pledges(uuid) to authenticated;
create or replace function public.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text
)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_giveback_pledges(p_organization_id)
$$;
revoke all on function public.partner_giveback_pledges(uuid) from public,anon;
grant execute on function public.partner_giveback_pledges(uuid) to authenticated;

-- 5. Reminder plumbing for a later email sender (no email is sent here):
-- active, non-demo pledges ending within p_within_days Detroit days, with the
-- business's owner/administrator contacts. Service role only; the sender must
-- record each reminder it sends.
create or replace function public.giveback_reminders_due(p_within_days integer default 30)
returns table(
  commitment_id uuid,partner_organization_id uuid,partner_name text,offer_id uuid,
  ends_on date,days_left integer,recipient_name text,contact_user_ids uuid[]
)
language sql stable security definer set search_path='' as $$
  select c.id,c.partner_organization_id,o.public_name,c.offer_id,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    (((c.ends_at at time zone 'America/Detroit')::date-1)-(now() at time zone 'America/Detroit')::date)::integer,
    r.public_name,
    array(select m.user_id from public.organization_memberships m
      where m.organization_id=c.partner_organization_id and m.status='active'
        and m.role in ('owner','administrator') order by m.user_id)
  from public.partner_contribution_commitments c
  join public.organizations o on o.id=c.partner_organization_id
  join public.donation_recipients r on r.id=c.donation_recipient_id
  where c.status='active' and c.is_demo=false
    and c.ends_at>now()
    and ((c.ends_at at time zone 'America/Detroit')::date-1)
        <=(now() at time zone 'America/Detroit')::date+least(greatest(coalesce(p_within_days,30),0),90)
  order by c.ends_at,c.id
$$;
revoke all on function public.giveback_reminders_due(integer) from public,anon,authenticated;
grant execute on function public.giveback_reminders_due(integer) to service_role;

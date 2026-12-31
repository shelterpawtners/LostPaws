-- #607, owner rules of 2026-12-30 (D-059 rows 6, 10 and 20; D-055, D-056).
--
--   * The monthly pledge budget counts redemptions. Claims no longer hold any of
--     it, so claims are not limited by codes already given out. When what is left
--     cannot cover one full pledge, new claims stop and an open code waits.
--   * The pledge goes to the shelter on the pet's ShelterCARD. The business's own
--     choice applies only when no card stands behind the claim.
--   * If that shelter cannot receive gifts yet, the pledge is recorded in its name
--     and waits. It falls due with the first monthly statement after the shelter
--     can receive.
--   * The smallest pledge for a redeemed reward is $1.
--
-- Pledges stay switched off (private.giveback_pledge_switch). No money moves and
-- no recorded pledge, payment or statement is rewritten.

-------------------------------------------------------------------------------
-- 1. When a shelter can receive
-------------------------------------------------------------------------------
-- The periods in which a recipient could receive gifts. Outside them, pledges in
-- its name are recorded and wait. Kept as history, so a later suspension or a new
-- authorization never changes a closed statement.
create table private.giveback_receiving_periods(
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.donation_recipients(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz,
  check (ends_at is null or ends_at>=starts_at)
);
create unique index giveback_receiving_periods_open_idx on private.giveback_receiving_periods(recipient_id) where ends_at is null;
create index giveback_receiving_periods_recipient_idx on private.giveback_receiving_periods(recipient_id,starts_at);
revoke all on private.giveback_receiving_periods from public,anon,authenticated;
insert into private.giveback_receiving_periods(recipient_id,starts_at)
select r.id,least(coalesce(r.authorized_at,now()),now()) from public.donation_recipients r
where private.giveback_recipient_is_authorized(r.id);

create function private.sync_receiving_period(p_recipient_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if private.giveback_recipient_is_authorized(p_recipient_id) then
    insert into private.giveback_receiving_periods(recipient_id,starts_at) values(p_recipient_id,now())
    on conflict (recipient_id) where ends_at is null do nothing;
  else
    update private.giveback_receiving_periods set ends_at=greatest(now(),starts_at)
    where recipient_id=p_recipient_id and ends_at is null;
  end if;
end $$;
revoke all on function private.sync_receiving_period(uuid) from public,anon,authenticated;
create function private.track_receiving_period() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='giving_providers' then
    perform private.sync_receiving_period(r.id) from public.donation_recipients r where r.giving_provider_id=new.id;
  else
    perform private.sync_receiving_period(new.id);
  end if;
  return null;
end $$;
revoke all on function private.track_receiving_period() from public,anon,authenticated;
create trigger donation_recipients_receiving_period
after insert or update on public.donation_recipients
for each row execute function private.track_receiving_period();
create trigger giving_providers_receiving_period
after update of status,provider_type on public.giving_providers
for each row execute function private.track_receiving_period();

create function private.recipient_receiving_at(p_recipient_id uuid,p_at timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.giveback_receiving_periods g
    where g.recipient_id=p_recipient_id and g.starts_at<=p_at and (g.ends_at is null or g.ends_at>p_at))
$$;
revoke all on function private.recipient_receiving_at(uuid,timestamptz) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 2. Which shelter receives the pledge
-------------------------------------------------------------------------------
create function private.normalized_shelter_name(p_name text) returns text
language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(coalesce(p_name,''),'\s+',' ','g')))
$$;
revoke all on function private.normalized_shelter_name(text) from public,anon,authenticated;

-- One recipient per organization, so a shelter's waiting pledges are never left
-- behind on a second row.
create unique index donation_recipients_one_per_organization
on public.donation_recipients(organization_id) where organization_id is not null and not is_demo;

-- Several recipients share one name and the card gives only the name: the pledges
-- wait on this row until an administrator settles which shelter is meant.
create table private.unresolved_shelter_names(
  normalized_name text primary key,
  recipient_id uuid not null unique references public.donation_recipients(id) on delete cascade
);
revoke all on private.unresolved_shelter_names from public,anon,authenticated;

-- The recipient row for a shelter, created as pending when there is none.
-- An organization uses its own row, or takes over the one unlinked row with its
-- name when no other shelter has that name. A card that gives only a name counts
-- only when one shelter has it, looking at organizations and recipient rows
-- alike; otherwise its pledges wait on the unresolved row. Registrations nobody
-- has reviewed yet change nothing.
create function private.recipient_for_shelter(p_organization_id uuid,p_name text) returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare
  v_name text:=left(btrim(regexp_replace(coalesce(
    (select o.public_name from public.organizations o where o.id=p_organization_id),p_name,''),'\s+',' ','g')),160);
  v_key text:=private.normalized_shelter_name(v_name);
  v_orgs uuid[];
  v_unlinked uuid[];
  v_shared boolean:=false;
  v_id uuid;
begin
  -- 'Unknown shelter' is what an adoption record says when nobody named one.
  if length(v_name)<2 or (p_organization_id is null and v_key='unknown shelter') then return null; end if;
  -- One new row per shelter, also when two counters redeem at the same moment.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recipient_for_shelter:'||v_key,0));
  if p_organization_id is not null then
    select r.id into v_id from public.donation_recipients r where r.organization_id=p_organization_id and r.is_demo=false;
    if v_id is not null then return v_id; end if;
  end if;

  -- Every shelter known by this name.
  select coalesce(array_agg(x.id),'{}') into v_orgs from (
    select o.id from public.organizations o
    where o.is_demo=false and o.status::text in ('active','suspended')
      and o.organization_type_code in ('shelter','rescue') and private.normalized_shelter_name(o.public_name)=v_key
    union
    select r.organization_id from public.donation_recipients r
    where r.is_demo=false and r.organization_id is not null and private.normalized_shelter_name(r.public_name)=v_key) x;
  select coalesce(array_agg(r.id),'{}') into v_unlinked from public.donation_recipients r
  where r.is_demo=false and r.organization_id is null and private.normalized_shelter_name(r.public_name)=v_key
    and not exists(select 1 from private.unresolved_shelter_names u where u.recipient_id=r.id);

  if p_organization_id is not null then
    if cardinality(v_unlinked)=1 and v_orgs=array[p_organization_id] then
      v_id:=v_unlinked[1];
      update public.donation_recipients set organization_id=p_organization_id where id=v_id;
      insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
      values(auth.uid(),'giveback_recipient.linked_to_shelter','donation_recipient',v_id,'success',
        jsonb_build_object('organization_id',p_organization_id));
    end if;
  elsif cardinality(v_orgs)>1 or cardinality(v_unlinked)>1
    or (cardinality(v_unlinked)=1 and exists(select 1 from public.donation_recipients r
          where r.is_demo=false and r.organization_id=any(v_orgs))) then
    v_shared:=true;
    select u.recipient_id into v_id from private.unresolved_shelter_names u where u.normalized_name=v_key;
  elsif cardinality(v_unlinked)=1 then
    v_id:=v_unlinked[1];
  else
    select r.id into v_id from public.donation_recipients r where r.is_demo=false and r.organization_id=any(v_orgs);
  end if;

  if v_id is null then
    insert into public.donation_recipients(organization_id,public_name,eligibility_status)
    values(p_organization_id,v_name,'pending') returning id into v_id;
    if v_shared then
      insert into private.unresolved_shelter_names(normalized_name,recipient_id) values(v_key,v_id);
    end if;
    insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
    values(auth.uid(),'giveback_recipient.opened_for_shelter','donation_recipient',v_id,'pending',
      jsonb_build_object('organization_id',p_organization_id,'name_shared',v_shared));
  end if;
  return v_id;
end $$;
revoke all on function private.recipient_for_shelter(uuid,text) from public,anon,authenticated;

-- GB-1's command, refusing a second row for a shelter that has one. A different
-- shelter with the same name needs separate_shelter = true.
create or replace function private.record_giveback_recipient(p_recipient_id uuid,p_terms jsonb)
returns uuid
language plpgsql security definer set search_path='' as $$
declare
  provider uuid;
  rid uuid:=p_recipient_id;
  v_status text:=coalesce(nullif(p_terms->>'eligibility_status',''),'pending');
  authorized_ref text:=nullif(btrim(p_terms->>'authorization_reference'),'');
  existing public.donation_recipients;
  v_org uuid:=nullif(p_terms->>'organization_id','')::uuid;
  v_key text:=private.normalized_shelter_name(p_terms->>'public_name');
  v_other uuid;
begin
  if not private.is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
  if v_status not in ('pending','eligible','ineligible','suspended') then raise exception 'Unsupported recipient status'; end if;

  select id into provider from public.giving_providers
    where provider_type='every_org' and is_demo=false order by created_at,id limit 1;
  if provider is null then
    insert into public.giving_providers(provider_type,name,status)
    values('every_org','Every.org','planned') returning id into provider;
  end if;

  -- One row per shelter: a second one would leave pledges waiting on the first.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recipient_for_shelter:'||v_key,0));
  select r.id into v_other from public.donation_recipients r
  where r.is_demo=false and r.id is distinct from rid and (r.organization_id=v_org
    or (rid is null and v_key<>'' and private.normalized_shelter_name(r.public_name)=v_key
      and (v_org is null or r.organization_id is null)
      and coalesce(p_terms->>'separate_shelter','')<>'true'))
  order by (r.organization_id is not distinct from v_org) desc,r.created_at,r.id limit 1;
  if v_other is not null then
    raise exception 'This shelter already has a recipient record. Update that record.'
      using errcode='23514',hint='recipient_exists',detail=v_other::text;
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
  -- The administrator has now said which shelter this row is.
  delete from private.unresolved_shelter_names where recipient_id=rid;

  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'giveback_recipient.record','donation_recipient',rid,v_status,
    jsonb_build_object('authorized',private.giveback_recipient_is_authorized(rid),
      'authorization_reference',authorized_ref,
      'ag_registration_checked_on',p_terms->>'ag_registration_checked_on'));
  return rid;
end $$;
revoke all on function private.record_giveback_recipient(uuid,jsonb) from public,anon;
grant execute on function private.record_giveback_recipient(uuid,jsonb) to authenticated;

-- Every recipient with its net pledges, so an administrator finds the rows that
-- hold waiting pledges. name_shared: several shelters have this name and the
-- ShelterCARD gave only the name.
create function public.admin_giveback_recipients()
returns table(recipient_id uuid,organization_id uuid,public_name text,designation text,eligibility_status text,
  can_receive boolean,name_shared boolean,pledged_minor bigint)
language plpgsql stable security definer set search_path='' as $$
#variable_conflict use_column
begin
  if not private.is_platform_admin() then raise exception 'Platform administrator required' using errcode='42501'; end if;
  return query
  select r.id,r.organization_id,r.public_name,r.designation,r.eligibility_status,
    private.giveback_recipient_is_authorized(r.id),
    exists(select 1 from private.unresolved_shelter_names u where u.recipient_id=r.id),
    coalesce(l.net,0)::bigint
  from public.donation_recipients r
  left join (select g.donation_recipient_id,sum(g.amount_minor) net from private.giveback_ledger(null) g group by 1) l
    on l.donation_recipient_id=r.id
  where r.is_demo=false
  order by r.public_name,r.id;
end $$;
revoke all on function public.admin_giveback_recipients() from public,anon;
grant execute on function public.admin_giveback_recipients() to authenticated;
-- The shelter on the ShelterCARD behind a redemption, or null. The pet is the
-- claimed pet; a Human offer has none, so the pet whose adoption proved the claim
-- counts. The card must stand: active, with a verified adoption record.
create function private.sheltercard_recipient(p_claim_id uuid,p_pet_id uuid) returns uuid
language plpgsql volatile security definer set search_path='' as $$
declare
  v_org uuid;
  v_name text;
begin
  select coalesce(k.shelter_organization_id,a.shelter_organization_id),coalesce(k.shelter_name,a.shelter_name)
    into v_org,v_name
  from public.pawsport_certificates k
  join public.pet_adoption_records a on a.id=k.adoption_record_id and a.record_status='verified'
  where k.pet_id=coalesce(p_pet_id,(
      select proof.pet_id from public.offer_claim_evidence_snapshots s
      join public.pet_adoption_records proof on proof.id=s.adoption_record_id
      where s.claim_id=p_claim_id))
    and k.status='active' and not k.is_demo and not a.is_demo
  order by k.issued_at desc,k.id limit 1;
  if not found then return null; end if;
  return private.recipient_for_shelter(v_org,v_name);
end $$;
revoke all on function private.sheltercard_recipient(uuid,uuid) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 3. The $1 minimum
-------------------------------------------------------------------------------
-- Not valid: an older, smaller pledge may stay as history, paused or ended, but
-- can never be created or made active again. A small recorded pledge can still be
-- cancelled when its redemption is reversed.
alter table public.partner_contribution_commitments
  add constraint partner_contribution_commitments_minimum_pledge
  check (commitment_kind<>'fixed_per_redemption' or amount_minor>=100 or status in ('paused','ended')) not valid;
alter table public.donation_intents
  add constraint donation_intents_minimum_pledge
  check (redemption_id is null or amount_minor>=100 or status in ('cancelled','converted','expired')) not valid;

-- GB-2's command with the $1 minimum.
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
  if amount<100 then
    raise exception 'The smallest pledge is $1 for each redeemed reward' using errcode='23514',hint='pledge_minimum';
  end if;
  if amount>100000 then raise exception 'amount_minor must be between 100 and 100000 cents'; end if;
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

-------------------------------------------------------------------------------
-- 4. The budget: redemptions only
-------------------------------------------------------------------------------
-- Holds existed only while pledges were open, which they never were.
do $$ begin
  if exists(select 1 from private.offer_claim_pledges) then
    raise exception 'offer_claim_pledges holds rows; review them before removing the table';
  end if;
end $$;
drop table private.offer_claim_pledges;

-- used: pledged in p_at's Detroit month. A reversal in the same month frees its
-- share; a later one is a credit in its own month.
drop function private.giveback_budget(uuid,timestamptz);
create function private.giveback_budget(p_commitment_id uuid,p_at timestamptz)
returns table(used_minor bigint,remaining_minor bigint)
language sql stable security definer set search_path='' as $$
  with month as (
    select m.first at time zone 'America/Detroit' starts,(m.first+interval '1 month') at time zone 'America/Detroit' ends
    from (select date_trunc('month',p_at at time zone 'America/Detroit') first) m
  ), sums as (
    select coalesce(sum(di.amount_minor),0)::bigint used
    from month m
    join public.economic_events e on e.source_type='partner_contribution_commitment' and e.source_id=p_commitment_id
      and e.status='finalized' and e.event_type='donation_intent'
      and e.effective_at>=m.starts and e.effective_at<m.ends
    join public.donation_intents di on di.economic_event_id=e.id
      and di.commitment_id=p_commitment_id and di.is_demo=false
    where not exists(
      select 1 from public.economic_events rv
      where rv.event_type='reversal' and rv.source_type='donation_intent'
        and rv.source_id=di.id and rv.status='finalized' and rv.effective_at<m.ends)
  )
  select s.used,greatest(c.monthly_cap_minor-s.used,0)
  from sums s join public.partner_contribution_commitments c on c.id=p_commitment_id
$$;
revoke all on function private.giveback_budget(uuid,timestamptz) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 5. Redemption
-------------------------------------------------------------------------------
-- The pledge a use of an offer records: the one people are shown, else the newest
-- running one whose chosen shelter cannot receive now. That one shows no badge and
-- its own shelter gets nothing new, but the ShelterCARD's shelter still does.
create function private.giveback_accrual_commitment(p_partner uuid,p_offer uuid,p_at timestamptz) returns uuid
language sql stable security definer set search_path='' as $$
  select coalesce(private.giveback_commitment_for(p_partner,p_offer,p_at),(
    select c.id from public.partner_contribution_commitments c
    where private.giveback_pledges_open()
      and c.partner_organization_id=p_partner and c.donation_recipient_id is not null
      and c.status='active' and c.is_demo=false and c.starts_at<=p_at and c.ends_at>p_at
      and (c.offer_id=p_offer or c.offer_id is null)
    order by (c.offer_id is null),c.created_at desc,c.id limit 1))
$$;
revoke all on function private.giveback_accrual_commitment(uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function private.accrue_partner_redemption_contributions(p_redemption_id uuid)
returns void
language plpgsql security definer set search_path='' as $$
declare
  r public.redemptions;
  c public.partner_contribution_commitments;
  amount bigint;
  effective timestamptz;
  event_id uuid;
  v_recipient uuid;
  v_recipient_org uuid;
  v_promised boolean;
begin
  if not private.giveback_pledges_open() then return; end if;
  select rr.* into r
  from public.redemptions rr
  join public.organizations o on o.id=rr.partner_organization_id
  where rr.id=p_redemption_id
    and rr.status='confirmed'
    and rr.is_demo=false
    and o.is_demo=false;
  if r.id is null then return; end if;
  effective:=coalesce(r.confirmed_at,now());

  for c in
    select *
    from public.partner_contribution_commitments pc
    where pc.partner_organization_id=r.partner_organization_id
      and pc.is_demo=false
      and pc.commitment_kind in ('fixed_per_redemption','percent_of_paid_amount')
      and pc.status='active'
      and (pc.starts_at is null or pc.starts_at<=effective)
      and (pc.ends_at is null or pc.ends_at>effective)
      and (pc.offer_id is null or pc.offer_id=r.offer_id)
    order by pc.created_at,pc.id
    for update of pc
  loop
    if c.donation_recipient_id is not null
      and c.id is distinct from private.giveback_accrual_commitment(r.partner_organization_id,r.offer_id,effective) then
      continue;
    end if;
    if exists(select 1 from public.donation_intents di where di.commitment_id=c.id and di.redemption_id=r.id) then
      continue;
    end if;

    if c.commitment_kind='fixed_per_redemption' then
      amount:=c.amount_minor;
    else
      amount:=floor((r.paid_amount_minor::numeric*c.percentage_bps::numeric)/10000)::bigint;
    end if;
    -- The smallest pledge is $1: a share of a small sale below it records none.
    if coalesce(amount,0)<100 then continue; end if;

    -- The ShelterCARD's shelter first, then the business's choice if it can receive.
    v_recipient:=null;
    v_promised:=false;
    if c.donation_recipient_id is not null then
      v_promised:=private.giveback_recipient_is_authorized(c.donation_recipient_id);
      v_recipient:=private.sheltercard_recipient(r.claim_id,r.pet_id);
      if v_recipient is null then
        if not v_promised then continue; end if;
        v_recipient:=c.donation_recipient_id;
      end if;
    end if;

    -- D-055: the full pledge or none, and a reward that promises a pledge is not
    -- redeemed without it. The commitment row is locked, so two counters can
    -- never both take the last of the budget.
    if c.monthly_cap_minor is not null
      and amount>(select b.remaining_minor from private.giveback_budget(c.id,effective) b) then
      if not v_promised then continue; end if;
      raise exception 'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.'
        using errcode='23514',hint='pledge_budget';
    end if;

    if v_recipient is distinct from c.donation_recipient_id then
      select d.organization_id into v_recipient_org from public.donation_recipients d where d.id=v_recipient;
    else
      v_recipient_org:=c.designated_recipient_organization_id;
    end if;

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
        'designated_recipient_organization_id',v_recipient_org,
        'donation_recipient_id',v_recipient,
        'recipient_source',case when v_recipient is distinct from c.donation_recipient_id then 'sheltercard' else 'business_choice' end,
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
      r.partner_organization_id,v_recipient,'redemption',r.id,amount,c.currency_code,'accrued',false,
      c.id,v_recipient_org,r.id,event_id
    );
    insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
    values(r.confirmed_by,'partner_contribution.accrue','redemption',r.id,'success',
      jsonb_build_object('commitment_id',c.id,'donation_recipient_id',v_recipient,
        'amount_minor',amount,'currency_code',c.currency_code));
  end loop;
end $$;
revoke all on function private.accrue_partner_redemption_contributions(uuid) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 6. The ledger follows the pledge's own recipient
-------------------------------------------------------------------------------
-- Every give-back pledge has carried its recipient since GB-1, so past rows read
-- the same as before.
create or replace function private.giveback_ledger(p_organization_id uuid)
returns table(partner_organization_id uuid,donation_recipient_id uuid,ledger_month date,amount_minor bigint)
language sql stable security definer set search_path='' as $$
  select di.partner_organization_id,di.recipient_id,
    date_trunc('month',e.effective_at at time zone 'America/Detroit')::date,di.amount_minor
  from public.donation_intents di
  join public.partner_contribution_commitments c
    on c.id=di.commitment_id and c.partner_organization_id=di.partner_organization_id
  join public.economic_events e
    on e.id=di.economic_event_id and e.status='finalized' and e.event_type='donation_intent'
   and e.source_type='partner_contribution_commitment' and e.source_id=c.id
  where di.recipient_id is not null and di.is_demo=false
    and (p_organization_id is null or di.partner_organization_id=p_organization_id)
  union all
  select di.partner_organization_id,di.recipient_id,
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
  where di.recipient_id is not null and di.is_demo=false
    and (p_organization_id is null or di.partner_organization_id=p_organization_id)
$$;
revoke all on function private.giveback_ledger(uuid) from public,anon,authenticated;

-- D-056's paid check: recorded payments cover a recipient's pledges oldest first.
create or replace function private.giveback_pledge_is_paid(p_intent_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  with target as (
    select di.id,di.partner_organization_id org_id,di.recipient_id,e.effective_at
    from public.donation_intents di
    join public.partner_contribution_commitments c on c.id=di.commitment_id
    join public.economic_events e on e.id=di.economic_event_id
    where di.id=p_intent_id and di.recipient_id is not null
  )
  select coalesce((
    select (select coalesce(sum(p.amount_minor),0) from public.partner_giveback_payments p
            where p.partner_organization_id=t.org_id and p.donation_recipient_id=t.recipient_id and p.is_demo=false
              and private.giveback_payment_status(p.id)<>'voided')
        >= (select sum(di.amount_minor)
            from public.donation_intents di
            join public.partner_contribution_commitments c on c.id=di.commitment_id
            join public.economic_events e on e.id=di.economic_event_id
            where di.partner_organization_id=t.org_id and di.recipient_id=t.recipient_id
              and di.is_demo=false and di.status<>'cancelled'
              and (e.effective_at,di.id)<=(t.effective_at,t.id))
    from target t),false)
$$;
revoke all on function private.giveback_pledge_is_paid(uuid) from public,anon,authenticated;

-- GB-1's command: a payment may go to any recipient this business has a pledge
-- for, once that recipient can receive.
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
  if recipient is null or not (exists(
    select 1 from public.partner_contribution_commitments c
    where c.partner_organization_id=p_organization_id and c.donation_recipient_id=recipient
      and c.status in ('active','paused','ended')
  ) or exists(
    select 1 from public.donation_intents di
    where di.partner_organization_id=p_organization_id and di.recipient_id=recipient and di.commitment_id is not null
  )) then raise exception 'No give-back to this recipient' using errcode='42501'; end if;
  -- It can receive now, or it could on the day the gift was paid.
  if not private.giveback_recipient_is_authorized(recipient) and not exists(
    select 1 from private.giveback_receiving_periods g where g.recipient_id=recipient
      and g.starts_at<(paid+1)::timestamp at time zone 'America/Detroit'
      and (g.ends_at is null or g.ends_at>paid::timestamp at time zone 'America/Detroit')
  ) then
    raise exception 'This shelter cannot receive gifts yet. The pledge stays recorded in its name.'
      using errcode='23514',hint='waiting_for_shelter';
  end if;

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

-------------------------------------------------------------------------------
-- 7. Monthly statements
-------------------------------------------------------------------------------
-- As GB-4, plus: while a shelter cannot receive yet, its months are not due. The
-- amount carries forward (waiting_for_shelter) into the first month that ends with
-- the shelter able to receive. A later suspension or authorization never changes a
-- closed statement.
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
      is_due:=total>0 and private.recipient_receiving_at(pair.recipient_id,
        least((mrow.m+interval '1 month') at time zone 'America/Detroit'-interval '1 microsecond',now()));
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
        settlement_status:='waiting_for_shelter';
        due_on:=null;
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

-------------------------------------------------------------------------------
-- 8. What the business sees
-------------------------------------------------------------------------------
-- budget_state: open | warning (80 percent of the month's budget is used) |
-- paused (what is left cannot cover one full pledge). recipient_name is the
-- business's own choice, used when no ShelterCARD names a shelter.
drop function public.partner_giveback_pledges(uuid);
drop function private.partner_giveback_pledges(uuid);
create function private.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text,
  used_minor bigint,remaining_minor bigint,budget_state text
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
    coalesce(r.public_name,'the rescue'),
    b.used_minor,b.remaining_minor,
    case when b.remaining_minor<c.amount_minor then 'paused'
      when b.used_minor*100>=c.monthly_cap_minor*80 then 'warning'
      else 'open' end
  from public.partner_contribution_commitments c
  join public.donation_recipients r on r.id=c.donation_recipient_id
  cross join lateral private.giveback_budget(c.id,now()) b
  where c.partner_organization_id=p_organization_id
    and c.status='active'
    and c.ends_at>now()
  order by c.ends_at,c.id;
end $$;
revoke all on function private.partner_giveback_pledges(uuid) from public,anon;
grant execute on function private.partner_giveback_pledges(uuid) to authenticated;
create function public.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text,
  used_minor bigint,remaining_minor bigint,budget_state text
)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_giveback_pledges(p_organization_id)
$$;
revoke all on function public.partner_giveback_pledges(uuid) from public,anon;
grant execute on function public.partner_giveback_pledges(uuid) to authenticated;

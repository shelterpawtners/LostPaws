-- #607: every offer carries a shelter pledge (owner, 2026-12-31; D-059 row 6).
--
-- All of this follows private.giveback_pledge_switch. While the switch is off,
-- nothing here changes: offers publish, list, claim and redeem as before.
-- Once it is on:
--   * An offer cannot go live, or be resumed, without a pledge of at least $1 a
--     use. A pledge saved with a draft starts when the offer goes live.
--   * A live offer without a running pledge is not listed and gives out no new
--     codes until the business adds one. Codes already given out still work.
--   * The pledge goes to the shelter on the pet's ShelterCARD, then to the
--     business's own choice, else to the shelter the Guardian picked.
--   * A Hero pledge is $5 or 5 percent of the typical sale, whichever is more.
-- Demo offers are exempt. No money moves and no recorded pledge changes.

-------------------------------------------------------------------------------
-- 1. The pledge: who may pick the shelter, and its level
-------------------------------------------------------------------------------
alter table public.partner_contribution_commitments
  add column recipient_by_guardian boolean not null default false,
  add column pledge_level text not null default 'standard' check (pledge_level in ('standard','hero'));
comment on column public.partner_contribution_commitments.recipient_by_guardian is
  'The business named no shelter: when no ShelterCARD names one, the Guardian picks.';

alter table public.partner_contribution_commitments
  drop constraint partner_contribution_commitments_giveback_shape,
  drop constraint partner_contribution_commitments_pledge_basis;
alter table public.partner_contribution_commitments
  add constraint partner_contribution_commitments_giveback_shape
  check ((donation_recipient_id is null and not recipient_by_guardian) or (
    not (recipient_by_guardian and donation_recipient_id is not null)
    and commitment_kind='fixed_per_redemption' and monthly_cap_minor is not null
    and starts_at is not null and ends_at is not null and currency_code='USD')),
  add constraint partner_contribution_commitments_pledge_basis
  check (
    (pledge_percent_bps is null and typical_sale_minor is null and pledge_level='standard')
    or (
      pledge_percent_bps is not null and typical_sale_minor is not null
      and commitment_kind='fixed_per_redemption'
      and (donation_recipient_id is not null or recipient_by_guardian)
      and (pledge_level='standard' or pledge_percent_bps>=500)
      and amount_minor=greatest((typical_sale_minor*pledge_percent_bps+5000)/10000,
        case pledge_level when 'hero' then 500 else 100 end)
    )
  );
drop index public.partner_contribution_commitments_one_active_giveback;
create unique index partner_contribution_commitments_one_active_giveback
  on public.partner_contribution_commitments(partner_organization_id,coalesce(offer_id,'00000000-0000-0000-0000-000000000000'::uuid))
  where status='active' and (donation_recipient_id is not null or recipient_by_guardian);

-- GB-2's command, plus the Guardian's pick, the Hero level and the floor: a
-- percentage that comes to less than the smallest pledge is saved as that.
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
  by_guardian boolean:=coalesce(p_terms->>'recipient_by_guardian','')='true';
  level text:=coalesce(nullif(p_terms->>'pledge_level',''),'standard');
  smallest bigint;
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
  if level not in ('standard','hero') then raise exception 'pledge_level must be standard or hero' using errcode='22023'; end if;
  smallest:=case level when 'hero' then 500 else 100 end;
  if amount<smallest then
    raise exception 'A Hero pledge is at least $5 for each redeemed reward' using errcode='23514',hint='hero_minimum';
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
    if amount<>greatest((typical*pct+5000)/10000,smallest) then
      raise exception 'amount_minor must equal the typical sale times the percentage, to the cent, or the smallest pledge when that is more';
    end if;
  end if;
  if level='hero' and coalesce(pct,0)<500 then
    raise exception 'A Hero pledge is $5 or 5 percent of the sale, whichever is more' using errcode='23514',hint='hero_minimum';
  end if;

  select * into org from public.organizations where id=p_organization_id;
  if org.id is null or org.status<>'active' or org.organization_type_code in ('shelter','rescue') then
    raise exception 'An active Pawtner organization is required';
  end if;
  if by_guardian and recipient is not null then
    raise exception 'Choose a shelter or let the Guardian pick, not both' using errcode='22023';
  end if;
  if not by_guardian and (recipient is null or not private.giveback_recipient_is_authorized(recipient)) then
    raise exception 'Recipient has not authorized give-back gifts' using errcode='42501';
  end if;
  if offer is not null and not exists(select 1 from public.offers o where o.id=offer and o.organization_id=p_organization_id) then
    raise exception 'Offer does not belong to this organization' using errcode='42501';
  end if;
  select organization_id into recipient_org from public.donation_recipients where id=recipient;

  insert into public.partner_contribution_commitments(
    id,partner_organization_id,commitment_kind,designated_recipient_organization_id,donation_recipient_id,
    offer_id,amount_minor,monthly_cap_minor,pledge_percent_bps,typical_sale_minor,currency_code,status,starts_at,ends_at,created_by,is_demo,
    recipient_by_guardian,pledge_level
  ) values(
    commitment_id,p_organization_id,'fixed_per_redemption',recipient_org,recipient,
    offer,amount,cap,pct,typical,'USD','draft',
    starts_on::timestamp at time zone 'America/Detroit',
    (ends_on+1)::timestamp at time zone 'America/Detroit',
    auth.uid(),org.is_demo,by_guardian,level
  );
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_giveback_commitment.create','partner_contribution_commitment',commitment_id,'success',
    jsonb_build_object('partner_organization_id',p_organization_id,'donation_recipient_id',recipient,'offer_id',offer,
      'amount_minor',amount,'monthly_cap_minor',cap,'starts_on',starts_on,'ends_on',ends_on,
      'recipient_by_guardian',by_guardian,'pledge_level',level,'pledge_percent_bps',pct,'typical_sale_minor',typical));
  return commitment_id;
end $$;
revoke all on function private.create_partner_giveback_commitment(uuid,jsonb) from public,anon;
grant execute on function private.create_partner_giveback_commitment(uuid,jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 2. The shelter a Guardian picks
-------------------------------------------------------------------------------
-- One choice per Guardian, kept until they change it. It is used only when no
-- ShelterCARD and no business choice names a shelter.
create table private.guardian_pledge_shelters(
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.donation_recipients(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index guardian_pledge_shelters_recipient_idx on private.guardian_pledge_shelters(recipient_id);
alter table private.guardian_pledge_shelters enable row level security;
revoke all on private.guardian_pledge_shelters from public,anon,authenticated;

create function public.choose_pledge_shelter(p_recipient_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.giveback_recipient_is_authorized(p_recipient_id) then
    raise exception 'Choose a shelter from the list' using errcode='23514',hint='shelter_not_listed';
  end if;
  insert into private.guardian_pledge_shelters(guardian_id,recipient_id) values(auth.uid(),p_recipient_id)
  on conflict(guardian_id) do update set recipient_id=excluded.recipient_id,updated_at=now();
end $$;
revoke all on function public.choose_pledge_shelter(uuid) from public,anon;
grant execute on function public.choose_pledge_shelter(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 3. Which pledge applies
-------------------------------------------------------------------------------
create or replace function private.giveback_commitment_for(p_partner uuid,p_offer uuid,p_at timestamptz)
returns uuid
language sql stable security definer set search_path='' as $$
  select c.id
  from public.partner_contribution_commitments c
  where private.giveback_pledges_open()
    and c.partner_organization_id=p_partner
    and c.status='active' and c.is_demo=false
    and c.starts_at<=p_at and c.ends_at>p_at
    and (c.offer_id=p_offer or c.offer_id is null)
    and (c.recipient_by_guardian or private.giveback_recipient_is_authorized(c.donation_recipient_id))
  order by (c.offer_id is null),c.created_at desc,c.id
  limit 1
$$;
revoke all on function private.giveback_commitment_for(uuid,uuid,timestamptz) from public,anon,authenticated;

create or replace function private.giveback_accrual_commitment(p_partner uuid,p_offer uuid,p_at timestamptz) returns uuid
language sql stable security definer set search_path='' as $$
  select coalesce(private.giveback_commitment_for(p_partner,p_offer,p_at),(
    select c.id from public.partner_contribution_commitments c
    where private.giveback_pledges_open()
      and c.partner_organization_id=p_partner and (c.donation_recipient_id is not null or c.recipient_by_guardian)
      and c.status='active' and c.is_demo=false and c.starts_at<=p_at and c.ends_at>p_at
      and (c.offer_id=p_offer or c.offer_id is null)
    order by (c.offer_id is null),c.created_at desc,c.id limit 1))
$$;
revoke all on function private.giveback_accrual_commitment(uuid,uuid,timestamptz) from public,anon,authenticated;

-- The pledge that ran when a code was given out, whatever happened to it since.
create function private.giveback_commitment_at_claim(p_claim_id uuid) returns uuid
language sql stable security definer set search_path='' as $$
  select c.id
  from public.offer_claims cl
  join public.offers o on o.id=cl.offer_id
  join public.partner_contribution_commitments c on c.partner_organization_id=o.organization_id
  where cl.id=p_claim_id and private.giveback_pledges_open()
    and (c.donation_recipient_id is not null or c.recipient_by_guardian)
    and c.status in ('active','paused','ended') and c.is_demo=false
    and c.created_at<=cl.claimed_at and c.starts_at<=cl.claimed_at and c.ends_at>cl.claimed_at
    and (c.offer_id=o.id or c.offer_id is null)
  order by (c.offer_id is null),c.created_at desc,c.id limit 1
$$;
revoke all on function private.giveback_commitment_at_claim(uuid) from public,anon,authenticated;

create function private.offer_has_required_pledge(p_offer public.offers) returns boolean
language sql stable security definer set search_path='' as $$
  select not private.giveback_pledges_open()
    or private.m1_offer_demo_state(p_offer.id)
    or private.giveback_accrual_commitment(p_offer.organization_id,p_offer.id,now()) is not null
$$;
revoke all on function private.offer_has_required_pledge(public.offers) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 4. Going live needs a pledge
-------------------------------------------------------------------------------
-- A saved or running pledge that covers the offer's first day.
create function private.assert_pledge_ready(p_offer_id uuid,p_starts_at timestamptz) returns void
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.giveback_pledges_open() or private.m1_offer_demo_state(p_offer_id) then return; end if;
  if not exists(
    select 1 from public.offers o
    join public.partner_contribution_commitments c on c.partner_organization_id=o.organization_id
    where o.id=p_offer_id and not c.is_demo
      and (c.donation_recipient_id is not null or c.recipient_by_guardian)
      and ((c.offer_id=o.id and c.status in ('draft','active')) or (c.offer_id is null and c.status='active'))
      and c.starts_at<=greatest(now(),p_starts_at) and c.ends_at>greatest(now(),p_starts_at)
  ) then
    raise exception 'Add a shelter pledge of at least $1 for each use before this offer goes live'
      using errcode='23514',hint='pledge_required';
  end if;
end $$;
revoke all on function private.assert_pledge_ready(uuid,timestamptz) from public,anon,authenticated;

create or replace function private.ba1_assert_offer_ready(p_version public.offer_versions) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[];
begin
  if exists (select 1 from public.offers o where o.id = p_version.offer_id and o.status = 'expired') then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  v_issues := private.db1a_offer_issues(p_version.id);
  -- D6: the one issue with its own message, so the business knows what to choose.
  if 'end_choice_missing' = any (v_issues) then
    raise exception 'Choose an end date or No expiration before publishing' using errcode = '23514',
      hint = 'end_choice_missing', detail = array_to_string(v_issues, ',');
  end if;
  if cardinality(v_issues) > 0 then
    raise exception 'The offer is not ready to publish' using errcode = '23514', detail = array_to_string(v_issues, ',');
  end if;
  if exists (select 1 from public.offer_locations ol
             where ol.offer_version_id = p_version.id and ol.applicability <> 'online')
     and not exists (select 1 from public.offers o
                     join public.organization_locations l on l.organization_id = o.organization_id
                     where o.id = p_version.offer_id and private.sa1_is_shop_address(l)) then
    raise exception 'Add the shop address before publishing an in-store offer' using errcode = '23514',
      hint = 'shop_address_missing';
  end if;
  perform private.assert_pledge_ready(p_version.offer_id, p_version.starts_at);
end $$;
revoke all on function private.ba1_assert_offer_ready(public.offer_versions) from public,anon,authenticated;

-- Start one pledge for an offer and end the one it replaces.
create function private.start_offer_pledge(p_commitment_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
  c public.partner_contribution_commitments;
begin
  select * into c from public.partner_contribution_commitments where id=p_commitment_id;
  with replaced as (
    update public.partner_contribution_commitments p set status='ended'
    where p.partner_organization_id=c.partner_organization_id and p.offer_id=c.offer_id and p.id<>c.id
      and p.status in ('active','paused') and (p.donation_recipient_id is not null or p.recipient_by_guardian)
    returning p.id)
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  select auth.uid(),'partner_contribution_commitment.ended','partner_contribution_commitment',r.id,'success',
    jsonb_build_object('reason','Replaced by a new pledge','replaced_by',c.id) from replaced r;
  update public.partner_contribution_commitments set status='active' where id=c.id;
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values(auth.uid(),'partner_contribution_commitment.active','partner_contribution_commitment',c.id,'success',
    jsonb_build_object('reason','Started with the offer','offer_id',c.offer_id));
end $$;
revoke all on function private.start_offer_pledge(uuid) from public,anon,authenticated;

-- Every way an offer goes live ends in this update: publishing, an approved
-- review, resuming and a released hold.
create function private.offer_goes_live_with_pledge() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  v_draft uuid;
  v_starts timestamptz;
begin
  if not private.giveback_pledges_open() or private.m1_offer_demo_state(new.id) then return null; end if;
  select v.starts_at into v_starts from public.offer_versions v where v.id=new.current_version_id;
  select c.id into v_draft from public.partner_contribution_commitments c
  where c.offer_id=new.id and c.partner_organization_id=new.organization_id and c.status='draft' and not c.is_demo
    and (c.donation_recipient_id is not null or c.recipient_by_guardian)
    and c.starts_at<=greatest(now(),v_starts) and c.ends_at>greatest(now(),v_starts)
    and not exists(select 1 from public.partner_contribution_commitments later
      where later.offer_id=c.offer_id and later.status<>'draft' and later.created_at>c.created_at)
  order by c.created_at desc,c.id limit 1;
  if v_draft is not null then perform private.start_offer_pledge(v_draft); end if;
  perform private.assert_pledge_ready(new.id,v_starts);
  return null;
end $$;
revoke all on function private.offer_goes_live_with_pledge() from public,anon,authenticated;
create trigger offers_go_live_with_pledge
after update of status,current_version_id on public.offers
for each row when (new.status='active'
  and (old.status is distinct from new.status or old.current_version_id is distinct from new.current_version_id))
execute function private.offer_goes_live_with_pledge();

-- Save the pledge for one offer. A draft offer keeps it until it goes live; a
-- live or paused offer starts it now, replacing the one before.
create function public.set_offer_pledge(p_offer_id uuid,p_terms jsonb)
returns table(commitment_id uuid,pledge_status text)
language plpgsql security definer set search_path='' as $$
declare
  o public.offers;
  v_id uuid;
begin
  select * into o from public.offers where id=p_offer_id for update;
  if o.id is null or not private.can_manage_org(o.organization_id,array['owner','administrator']) then
    raise exception 'Only an owner or administrator of the business can set a pledge' using errcode='42501';
  end if;
  if o.status='expired' then raise exception 'This offer has ended' using errcode='23514'; end if;
  v_id:=private.create_partner_giveback_commitment(o.organization_id,p_terms||jsonb_build_object('offer_id',o.id));
  if o.status in ('active','suspended') then perform private.start_offer_pledge(v_id); end if;
  return query select v_id,c.status from public.partner_contribution_commitments c where c.id=v_id;
end $$;
revoke all on function public.set_offer_pledge(uuid,jsonb) from public,anon;
grant execute on function public.set_offer_pledge(uuid,jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 5. Listing and claiming
-------------------------------------------------------------------------------
create or replace function private.if05_offer_open(p_offer public.offers, p_version public.offer_versions) returns boolean
language sql stable set search_path = '' as $$
  select p_offer.id is not null and p_version.id is not null and p_offer.market_side is not null
    and p_offer.status = 'active'
    and p_version.status in ('published', 'scheduled') and p_version.published_at is not null
    and (p_version.starts_at is null or p_version.starts_at <= now())
    and (p_version.ends_at is null or p_version.ends_at > now())
    and exists (select 1 from public.organizations g where g.id = p_offer.organization_id and g.status = 'active')
    and private.organization_market_side_is_active(p_offer.organization_id, p_offer.market_side)
    and private.offer_has_required_pledge(p_offer)
    and coalesce((select s.scope_kind <> 'group' or private.m1_group_scope_state(p_version.id) = 'connected'
                  from public.offer_version_scopes s where s.offer_version_id = p_version.id), false)
$$;
revoke all on function private.if05_offer_open(public.offers,public.offer_versions) from public,anon,authenticated;

create or replace function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null,
  p_community_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean, business_logo_path text,
  remaining_quantity integer)
language sql stable security definer set search_path = '' as $$
  select p.*, private.public_business_logo_path(g.id, g.logo_path),
         private.ro09_remaining(o.id, v.availability_limit)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and private.offer_has_required_pledge(o)
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
    and (p_community_id is null or private.is_active_community_participant(o.organization_id, p_community_id))
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid,text,uuid,uuid) from public;
grant execute on function public.public_structured_offers(uuid,text,uuid,uuid) to anon,authenticated;

-- A claim that no ShelterCARD and no business choice stands behind waits until
-- the Guardian has picked a shelter. The evidence row names the pet that proved
-- a People claim, so the check runs once it is written.
create function private.claim_needs_pledge_shelter() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  cl public.offer_claims;
  c public.partner_contribution_commitments;
begin
  if not private.giveback_pledges_open() then return null; end if;
  select * into cl from public.offer_claims where id=new.claim_id;
  if cl.guardian_id is null or private.m1_offer_demo_state(cl.offer_id) then return null; end if;
  select p.* into c from public.partner_contribution_commitments p
  where p.id=private.giveback_accrual_commitment(new.organization_id,cl.offer_id,now());
  if c.id is null or private.giveback_recipient_is_authorized(c.donation_recipient_id)
    or exists(select 1 from private.guardian_pledge_shelters g where g.guardian_id=cl.guardian_id
      and private.giveback_recipient_is_authorized(g.recipient_id))
    or exists(
      select 1 from public.pawsport_certificates k
      left join public.pet_adoption_records a on a.id=k.adoption_record_id
      where k.pet_id=coalesce(cl.pet_id,(select proof.pet_id from public.pet_adoption_records proof where proof.id=new.adoption_record_id))
        and private.s1_certificate_stands(k) and not k.is_demo and not coalesce(a.is_demo,false)
        and (coalesce(k.shelter_organization_id,a.shelter_organization_id) is not null
          or private.normalized_shelter_name(coalesce(k.shelter_name,a.shelter_name)) not in ('','unknown shelter')))
  then return null; end if;
  raise exception 'Pick the shelter that receives this offer''s pledge' using errcode='23514',hint='shelter_choice';
end $$;
revoke all on function private.claim_needs_pledge_shelter() from public,anon,authenticated;
create trigger offer_claim_evidence_snapshots_pledge_shelter
after insert on public.offer_claim_evidence_snapshots
for each row execute function private.claim_needs_pledge_shelter();

-------------------------------------------------------------------------------
-- 6. Redemption
-------------------------------------------------------------------------------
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
  v_commitment uuid;
  v_source text;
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
  -- The pledge in force now, else the one in force when the code was given out,
  -- so ending a pledge never leaves an issued code without one.
  v_commitment:=coalesce(private.giveback_accrual_commitment(r.partner_organization_id,r.offer_id,effective),
    private.giveback_commitment_at_claim(r.claim_id));

  for c in
    select *
    from public.partner_contribution_commitments pc
    where pc.partner_organization_id=r.partner_organization_id
      and pc.is_demo=false
      and pc.commitment_kind in ('fixed_per_redemption','percent_of_paid_amount')
      and (pc.id=v_commitment or (
        pc.donation_recipient_id is null and not pc.recipient_by_guardian
        and pc.status='active'
        and (pc.starts_at is null or pc.starts_at<=effective)
        and (pc.ends_at is null or pc.ends_at>effective)
        and (pc.offer_id is null or pc.offer_id=r.offer_id)))
    order by pc.created_at,pc.id
    for update of pc
  loop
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

    -- The ShelterCARD's shelter first, then the business's choice if it can
    -- receive, then the shelter the Guardian picked.
    v_recipient:=null;
    v_promised:=false;
    if c.id=v_commitment then
      v_promised:=c.recipient_by_guardian or private.giveback_recipient_is_authorized(c.donation_recipient_id);
      v_recipient:=private.sheltercard_recipient(r.claim_id,r.pet_id);
      if v_recipient is not null then
        v_source:='sheltercard';
      elsif private.giveback_recipient_is_authorized(c.donation_recipient_id) then
        v_recipient:=c.donation_recipient_id;
        v_source:='business_choice';
      else
        select g.recipient_id into v_recipient from private.guardian_pledge_shelters g where g.guardian_id=r.guardian_id;
        if v_recipient is null then continue; end if;
        v_source:='guardian_choice';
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
        'recipient_source',coalesce(v_source,'business_choice'),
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
-- 7. What people see
-------------------------------------------------------------------------------
-- recipient_name is null when the Guardian picks.
create or replace function public.public_offer_giveback(p_offer_id uuid)
returns table(
  partner_name text,amount_minor bigint,monthly_cap_minor bigint,currency_code text,
  starts_on date,ends_on date,recipient_name text,recipient_designation text,giving_partner_name text,
  recipient_listing_id uuid
)
language sql stable security definer set search_path='' as $$
  select o.public_name,c.amount_minor,c.monthly_cap_minor,c.currency_code::text,
    (c.starts_at at time zone 'America/Detroit')::date,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    r.public_name,r.designation,p.name,l.id
  from public.offers f
  join public.organizations o on o.id=f.organization_id and o.status='active' and o.is_demo=false
  join public.partner_contribution_commitments c
    on c.id=private.giveback_commitment_for(f.organization_id,f.id,now())
  left join public.donation_recipients r on r.id=c.donation_recipient_id
  left join lateral (select g.name from public.giving_providers g
    where g.id=r.giving_provider_id or (r.id is null and g.provider_type='every_org' and not g.is_demo)
    order by g.created_at,g.id limit 1) p on true
  left join public.organization_directory_listings l
    on l.organization_id=r.organization_id and l.listing_status not in ('merged','suppressed')
  where f.id=p_offer_id and f.status='active'
    and (f.expires_at is null or f.expires_at>now())
$$;
revoke all on function public.public_offer_giveback(uuid) from public;
grant execute on function public.public_offer_giveback(uuid) to anon,authenticated;

create or replace function public.giveback_reminders_due(p_within_days integer default 30)
returns table(
  commitment_id uuid,partner_organization_id uuid,partner_name text,offer_id uuid,
  ends_on date,days_left integer,recipient_name text,contact_user_ids uuid[]
)
language sql stable security definer set search_path='' as $$
  select c.id,c.partner_organization_id,o.public_name,c.offer_id,
    ((c.ends_at at time zone 'America/Detroit')::date-1),
    (((c.ends_at at time zone 'America/Detroit')::date-1)-(now() at time zone 'America/Detroit')::date)::integer,
    coalesce(r.public_name,'the Guardian’s choice'),
    array(select m.user_id from public.organization_memberships m
      where m.organization_id=c.partner_organization_id and m.status='active'
        and m.role in ('owner','administrator') order by m.user_id)
  from public.partner_contribution_commitments c
  join public.organizations o on o.id=c.partner_organization_id
  left join public.donation_recipients r on r.id=c.donation_recipient_id
  where (c.donation_recipient_id is not null or c.recipient_by_guardian)
    and c.status='active' and c.is_demo=false
    and c.ends_at>now()
    and ((c.ends_at at time zone 'America/Detroit')::date-1)
        <=(now() at time zone 'America/Detroit')::date+least(greatest(coalesce(p_within_days,30),0),90)
  order by c.ends_at,c.id
$$;
revoke all on function public.giveback_reminders_due(integer) from public,anon,authenticated;

drop function public.partner_giveback_pledges(uuid);
drop function private.partner_giveback_pledges(uuid);
create function private.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text,
  used_minor bigint,remaining_minor bigint,budget_state text,pledge_level text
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
    coalesce(r.public_name,'the Guardian’s choice'),
    b.used_minor,b.remaining_minor,
    case when b.remaining_minor<c.amount_minor then 'paused'
      when b.used_minor*100>=c.monthly_cap_minor*80 then 'warning'
      else 'open' end,c.pledge_level
  from public.partner_contribution_commitments c
  left join public.donation_recipients r on r.id=c.donation_recipient_id
  cross join lateral private.giveback_budget(c.id,now()) b
  where c.partner_organization_id=p_organization_id
    and (c.donation_recipient_id is not null or c.recipient_by_guardian)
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
  used_minor bigint,remaining_minor bigint,budget_state text,pledge_level text
)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_giveback_pledges(p_organization_id)
$$;
revoke all on function public.partner_giveback_pledges(uuid) from public,anon;
grant execute on function public.partner_giveback_pledges(uuid) to authenticated;

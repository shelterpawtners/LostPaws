-- GB-4 (#583, #607): the give-back rules follow D-055, D-056 and #607.
--
--   * Pledges are off until approved. private.giveback_pledge_switch is the
--     server-side switch: append-only, empty means off, the newest row decides.
--     While it is off no pledge can be created, activated, held or accrued, no
--     offer is shown as giving back, and claims and redemptions work as usual.
--   * D-055: a redemption records the full pledge or none. A claim holds one full
--     pledge of the month's budget, so every issued code keeps its pledge. When
--     the budget cannot cover another, new claims stop with hint pledge_budget.
--     Held codes count against each month until they are used or expire, so a
--     month's pledges never pass the monthly budget either.
--   * #607: every positive statement is due on the 10th of the next month. Small
--     amounts no longer wait for the quarter end. Credits still carry forward.
--   * D-056: a pledge already paid stays with the shelter after a later refund.
--     The reversal and its reason are still recorded; no credit is made.
--
-- Nothing is rewritten and no money moves. The replaced functions keep their
-- signatures except partner_giveback_pledges, which adds four last columns.

-------------------------------------------------------------------------------
-- 1. The switch
-------------------------------------------------------------------------------
create table private.giveback_pledge_switch (
  id bigint generated always as identity primary key,
  pledges_open boolean not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  created_at timestamptz not null default now()
);
alter table private.giveback_pledge_switch enable row level security;
revoke all on private.giveback_pledge_switch from public, anon, authenticated;
create trigger giveback_pledge_switch_append_only
before update or delete on private.giveback_pledge_switch
for each row execute function private.block_all_mutation();
comment on table private.giveback_pledge_switch is
  'Newest row decides; empty means off. Add a row only with owner approval, citing it in reason. No API can write here.';

create function private.giveback_pledges_open() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select s.pledges_open from private.giveback_pledge_switch s order by s.id desc limit 1),false)
$$;
revoke all on function private.giveback_pledges_open() from public,anon,authenticated;

-- Creating or activating a pledge is refused while the switch is off, whichever
-- command or client tries it. Pausing and ending always work.
create function private.guard_pledge_switch() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not private.giveback_pledges_open()
     and (tg_op='INSERT' or (new.status='active' and old.status is distinct from 'active')) then
    raise exception 'Shelter pledges are not open yet' using errcode='23514',hint='pledges_off';
  end if;
  return new;
end $$;
revoke all on function private.guard_pledge_switch() from public,anon,authenticated;
create trigger partner_contribution_commitments_pledge_switch
before insert or update of status on public.partner_contribution_commitments
for each row execute function private.guard_pledge_switch();
create trigger donation_intents_pledge_switch
before insert on public.donation_intents
for each row execute function private.guard_pledge_switch();

-- As GB-1, plus the switch.
create or replace function private.giveback_commitment_for(p_partner uuid,p_offer uuid,p_at timestamptz)
returns uuid
language sql stable security definer set search_path='' as $$
  select c.id
  from public.partner_contribution_commitments c
  where private.giveback_pledges_open()
    and c.partner_organization_id=p_partner
    and c.donation_recipient_id is not null
    and c.status='active' and c.is_demo=false
    and c.starts_at<=p_at and c.ends_at>p_at
    and (c.offer_id=p_offer or c.offer_id is null)
    and private.giveback_recipient_is_authorized(c.donation_recipient_id)
  order by (c.offer_id is null),c.created_at desc,c.id
  limit 1
$$;
revoke all on function private.giveback_commitment_for(uuid,uuid,timestamptz) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 2. The budget
-------------------------------------------------------------------------------
-- The full pledge a claimed code holds. It is open while the claim can still be
-- used; nothing has to release it.
create table private.offer_claim_pledges (
  claim_id uuid primary key references public.offer_claims(id) on delete cascade,
  commitment_id uuid not null references public.partner_contribution_commitments(id),
  amount_minor bigint not null check (amount_minor>0),
  created_at timestamptz not null default now()
);
create index offer_claim_pledges_commitment_idx on private.offer_claim_pledges(commitment_id);
alter table private.offer_claim_pledges enable row level security;
revoke all on private.offer_claim_pledges from public, anon, authenticated;
create trigger offer_claim_pledges_no_update
before update on private.offer_claim_pledges
for each row execute function private.block_all_mutation();

-- used: pledged in p_at's Detroit month. A reversal in the same month frees its
-- share; a later one is a credit in its own month. held: claimed codes still open.
create function private.giveback_budget(p_commitment_id uuid,p_at timestamptz)
returns table(used_minor bigint,held_minor bigint,remaining_minor bigint)
language sql stable security definer set search_path='' as $$
  with month as (
    select m.first at time zone 'America/Detroit' starts,(m.first+interval '1 month') at time zone 'America/Detroit' ends
    from (select date_trunc('month',p_at at time zone 'America/Detroit') first) m
  ), sums as (
    select
      (select coalesce(sum(di.amount_minor),0)::bigint
       from public.donation_intents di
       join public.economic_events e on e.id=di.economic_event_id
         and e.status='finalized' and e.event_type='donation_intent'
         and e.source_type='partner_contribution_commitment' and e.source_id=di.commitment_id
       where di.commitment_id=p_commitment_id and di.is_demo=false
         and e.effective_at>=m.starts and e.effective_at<m.ends
         and not exists(
           select 1 from public.economic_events rv
           where rv.event_type='reversal' and rv.source_type='donation_intent'
             and rv.source_id=di.id and rv.status='finalized' and rv.effective_at<m.ends)) used,
      -- One minute of grace: a code confirmed as it expires still has its budget.
      (select coalesce(sum(p.amount_minor),0)::bigint
       from private.offer_claim_pledges p
       join public.offer_claims c on c.id=p.claim_id
       where p.commitment_id=p_commitment_id and c.status in ('claimed','reserved')
         and coalesce(c.expires_at,'infinity')>now()-interval '1 minute') held
    from month m
  )
  select s.used,s.held,greatest(c.monthly_cap_minor-s.used-s.held,0)
  from sums s join public.partner_contribution_commitments c on c.id=p_commitment_id
$$;
revoke all on function private.giveback_budget(uuid,timestamptz) from public,anon,authenticated;

-- True when the offer's pledge cannot cover one more full pledge this month.
create function private.giveback_budget_short(p_offer public.offers) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((
    select b.remaining_minor<c.amount_minor
    from public.partner_contribution_commitments c
    cross join lateral private.giveback_budget(c.id,now()) b
    where c.id=private.giveback_commitment_for(p_offer.organization_id,p_offer.id,now())
      and not private.m1_offer_demo_state(p_offer.id)),false)
$$;
revoke all on function private.giveback_budget_short(public.offers) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 3. Claiming: RO-09's rules plus the pledge budget
-------------------------------------------------------------------------------
-- The limit that refuses a new claim: availability | per_guardian | per_pet |
-- pledge_budget | null. Shared by claim and preview.
create or replace function private.ro09_limit_reached(p_offer public.offers, p_version public.offer_versions,
                                           p_guardian_id uuid, p_pet_id uuid) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_account_limit integer := case when p_offer.market_side = 'people'
    then least(p_version.per_user_limit, p_version.per_pet_limit) else p_version.per_user_limit end;
begin
  if private.ro09_remaining(p_offer.id, p_version.availability_limit) = 0 then
    return 'availability';
  end if;
  if v_account_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_id = p_offer.id and c.guardian_id = p_guardian_id and c.status <> 'cancelled') >= v_account_limit then
    return 'per_guardian';
  end if;
  if p_offer.market_side = 'pets' and p_pet_id is not null and p_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_id = p_offer.id and c.pet_id = p_pet_id and c.status <> 'cancelled') >= p_version.per_pet_limit then
    return 'per_pet';
  end if;
  if private.giveback_budget_short(p_offer) then
    return 'pledge_budget';
  end if;
  return null;
end $$;
revoke all on function private.ro09_limit_reached(public.offers, public.offer_versions, uuid, uuid) from public, anon, authenticated;

create or replace function public.claim_structured_offer(
  p_offer_id uuid,
  p_pet_id uuid default null,
  p_item_id uuid default null,
  p_expected_offer_version_id uuid default null,
  p_expected_tier text default null
) returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb,
                offer_version_id uuid, offer_ends_at timestamptz, offer_open_ended boolean,
                pet_id uuid, pet_name text, pet_photo_path text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_scope public.offer_version_scopes;
  v_choice record;
  v_benefit public.offer_version_benefits;
  v_item uuid;
  v_item_revision integer;
  v_group_revision integer;
  v_claim uuid := gen_random_uuid();
  v_token uuid := gen_random_uuid();
  v_raw text;
  v_attempt integer := 0;
  v_expires timestamptz;
  v_limit text;
  v_claim_pet uuid;
  v_demo boolean;
  v_pledge public.partner_contribution_commitments;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expected_tier is not null and p_expected_tier not in ('standard', 'certified') then
    raise exception 'Expected tier must be standard or certified' using errcode = '22023';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if not private.if05_offer_open(v_offer, v_version) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  if p_expected_offer_version_id is not null and p_expected_offer_version_id <> v_version.id then
    raise exception 'This offer changed. Review it before claiming.' using errcode = '23514', hint = 'preview_changed';
  end if;

  if p_pet_id is not null then
    if not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
      raise exception 'Pet is not under your guardianship' using errcode = '42501';
    end if;
  end if;
  -- Lock order: offer, version, pets. Revocation and guardianship changes wait.
  -- A Human offer belongs to the account, so its claim keeps no pet and every
  -- linked pet that could prove the certified tier is locked.
  if v_offer.market_side = 'people' then
    perform 1 from public.pets p
    where p.id in (select private.ro09_linked_pets(v_uid)) order by p.id for share;
  else
    v_claim_pet := p_pet_id;
    perform 1 from public.pets p where p.id = p_pet_id for share;
  end if;

  select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, v_claim_pet, v_uid) c;
  if v_choice.tier is null then
    if v_choice.reason = 'pet_required' then
      raise exception 'Choose a pet to claim this offer' using errcode = '23514', hint = 'pet_required';
    end if;
    if v_choice.reason in ('pet_inactive', 'pets_side_after_death') then
      raise exception 'This pet cannot be used for this offer' using errcode = '23514', hint = 'pet_ineligible',
        detail = v_choice.reason;
    end if;
    raise exception 'This offer is for adopted shelter pets' using errcode = '23514', hint = 'certified_only',
      detail = v_choice.reason;
  end if;
  if p_expected_tier is not null and p_expected_tier <> v_choice.tier then
    raise exception 'Your benefit for this offer changed. Review it before claiming.' using errcode = '23514',
      hint = 'preview_changed', detail = v_choice.reason;
  end if;
  select b.* into v_benefit from public.offer_version_benefits b
  where b.offer_version_id = v_version.id and b.tier = v_choice.tier;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_version.id;
  v_item := private.r3_claim_item(v_version.id, p_item_id);

  -- GB-4: a pledge can cover several offers, so its own row is locked too. Two
  -- claims can then never both take the last of its budget.
  v_demo := private.m1_offer_demo_state(v_offer.id);
  if not v_demo then
    select c.* into v_pledge from public.partner_contribution_commitments c
    where c.id = private.giveback_commitment_for(v_offer.organization_id, v_offer.id, now()) for update;
  end if;

  -- Limits, under the offer row lock so simultaneous claims are counted in turn.
  v_limit := private.ro09_limit_reached(v_offer, v_version, v_uid, v_claim_pet);
  if v_limit = 'availability' then
    raise exception 'Offer inventory is no longer available' using errcode = '23514', hint = 'availability';
  elsif v_limit = 'per_guardian' then
    raise exception 'Per-user claim limit reached' using errcode = '23514', hint = 'per_guardian';
  elsif v_limit = 'per_pet' then
    raise exception 'Per-pet claim limit reached' using errcode = '23514', hint = 'per_pet';
  elsif v_limit = 'pledge_budget' then
    raise exception 'Offer paused: this month''s shelter pledge budget is used up' using errcode = '23514', hint = 'pledge_budget';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  -- D5: a fresh short code; a digest collision with any earlier token draws again.
  loop
    v_raw := private.d5_new_redeem_code();
    v_attempt := v_attempt + 1;
    begin
      insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
      values (v_token, 'guardian_redemption', private.d5_redeem_digest(v_raw), 'offer_claim', v_claim, v_expires, v_uid);
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_uid, v_claim_pet, 'claimed', v_expires, v_token, v_demo);

  if v_pledge.id is not null then
    insert into private.offer_claim_pledges(claim_id, commitment_id, amount_minor)
    values (v_claim, v_pledge.id, v_pledge.amount_minor);
  end if;

  if v_scope.item_group_id is not null then
    select g.revision into v_group_revision from public.catalog_item_groups g where g.id = v_scope.item_group_id;
  end if;
  if v_item is not null then
    select i.revision into v_item_revision from public.catalog_items i where i.id = v_item;
  end if;
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision,
    eligibility_basis, adoption_record_id, transition_id)
  values (v_claim, v_offer.id, v_version.id, v_offer.organization_id, v_offer.market_side,
    v_choice.tier, v_benefit.id, v_scope.scope_kind, v_scope.item_group_id, v_group_revision, v_item, v_item_revision,
    v_choice.basis, v_choice.adoption_record_id, v_choice.transition_id);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.claim', 'offer_claim', v_claim, 'success',
          jsonb_build_object('offer_id', v_offer.id, 'version_id', v_version.id, 'tier', v_choice.tier,
                             'basis', v_choice.basis));
  return query
  select v_claim, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4), v_expires, v_choice.tier,
         private.db1a_benefit_json(v_version.id, v_choice.tier),
         v_version.id, v_version.ends_at, v_version.open_ended,
         v_claim_pet, pp.pet_name, pp.pet_photo_path
  from (select 1) one
  left join private.d5_claim_pet(v_claim_pet, v_uid) pp on true;
end $$;
revoke all on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- 4. Redemption and reversal
-------------------------------------------------------------------------------
-- GB-1's accrual without partial pledges.
create or replace function private.accrue_partner_redemption_contributions(p_redemption_id uuid)
returns void
language plpgsql security definer set search_path='' as $$
declare
  r public.redemptions;
  c public.partner_contribution_commitments;
  amount bigint;
  held private.offer_claim_pledges;
  effective timestamptz;
  event_id uuid;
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
  select * into held from private.offer_claim_pledges p where p.claim_id=r.claim_id;

  for c in
    select *
    from public.partner_contribution_commitments pc
    where pc.partner_organization_id=r.partner_organization_id
      and pc.is_demo=false
      and pc.commitment_kind in ('fixed_per_redemption','percent_of_paid_amount')
      -- A claimed code keeps its pledge when the pledge has since been paused,
      -- ended or replaced.
      and (pc.id=held.commitment_id or (
        pc.status='active'
        and (pc.starts_at is null or pc.starts_at<=effective)
        and (pc.ends_at is null or pc.ends_at>effective)
        and (pc.offer_id is null or pc.offer_id=r.offer_id)))
    order by pc.created_at,pc.id
    for update of pc
  loop
    if c.donation_recipient_id is not null then
      if held.claim_id is null then
        if c.id is distinct from private.giveback_commitment_for(r.partner_organization_id,r.offer_id,effective) then continue; end if;
      elsif c.id<>held.commitment_id or not private.giveback_recipient_is_authorized(c.donation_recipient_id) then
        continue;
      end if;
    end if;

    if c.commitment_kind='fixed_per_redemption' then
      amount:=c.amount_minor;
    elsif r.paid_amount_minor is not null then
      amount:=floor((r.paid_amount_minor::numeric*c.percentage_bps::numeric)/10000)::bigint;
    else
      amount:=null;
    end if;

    -- D-055: the full pledge or none. A claimed code already holds its budget; a
    -- redemption without one needs a full pledge left this month.
    if c.id=held.commitment_id then
      amount:=held.amount_minor;
    elsif c.monthly_cap_minor is not null and coalesce(amount,0)>0
      and amount>(select b.remaining_minor from private.giveback_budget(c.id,effective) b) then
      amount:=null;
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

-- D-056: has this pledge been paid? Recorded payments cover a business's pledges
-- to one recipient oldest first; pledges already credited are left out. Paid
-- means sent to the giving partner, because it cannot be called back.
create function private.giveback_pledge_is_paid(p_intent_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  with target as (
    select di.id,di.partner_organization_id org_id,c.donation_recipient_id recipient_id,e.effective_at
    from public.donation_intents di
    join public.partner_contribution_commitments c on c.id=di.commitment_id
    join public.economic_events e on e.id=di.economic_event_id
    where di.id=p_intent_id and c.donation_recipient_id is not null
  )
  select coalesce((
    select (select coalesce(sum(p.amount_minor),0) from public.partner_giveback_payments p
            where p.partner_organization_id=t.org_id and p.donation_recipient_id=t.recipient_id and p.is_demo=false
              and private.giveback_payment_status(p.id)<>'voided')
        >= (select sum(di.amount_minor)
            from public.donation_intents di
            join public.partner_contribution_commitments c on c.id=di.commitment_id
            join public.economic_events e on e.id=di.economic_event_id
            where di.partner_organization_id=t.org_id and c.donation_recipient_id=t.recipient_id
              and di.is_demo=false and di.status<>'cancelled'
              and (e.effective_at,di.id)<=(t.effective_at,t.id))
    from target t),false)
$$;
revoke all on function private.giveback_pledge_is_paid(uuid) from public,anon,authenticated;

-- Checkpoint 6's reversal, except that a paid pledge stays. redemption_events
-- holds who reversed the redemption and why.
create or replace function private.reverse_partner_redemption_contributions(p_redemption_id uuid)
returns void
language plpgsql security definer set search_path='' as $$
declare
  i public.donation_intents;
  reversal_event_id uuid;
begin
  for i in
    select *
    from public.donation_intents di
    where di.redemption_id=p_redemption_id
      and di.status in ('accrued','ready')
      and di.is_demo=false
    order by di.created_at,di.id
    for update
  loop
    if private.giveback_pledge_is_paid(i.id) then
      insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
      values(auth.uid(),'partner_contribution.kept_after_refund','donation_intent',i.id,'success',
        jsonb_build_object('redemption_id',p_redemption_id,'amount_minor',i.amount_minor,'decision','D-056'));
      continue;
    end if;
    reversal_event_id:=gen_random_uuid();
    insert into public.economic_events(
      id,event_type,source_type,source_id,reverses_event_id,status,effective_at,finalized_at,
      created_by,is_demo,metadata
    ) values(
      reversal_event_id,'reversal','donation_intent',i.id,i.economic_event_id,'finalized',
      now(),now(),auth.uid(),false,
      jsonb_build_object('redemption_id',p_redemption_id,'reason_code','redemption_reversed')
    );
    insert into public.economic_event_lines(
      economic_event_id,line_type,account_reference,amount_minor,currency_code
    ) values(
      reversal_event_id,'partner_contribution_accrual_reversal',i.partner_organization_id::text,
      -i.amount_minor,i.currency_code
    );
    update public.donation_intents
      set status='cancelled',cancelled_at=now(),cancellation_reason='redemption_reversed'
      where id=i.id;
    insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
    values(auth.uid(),'partner_contribution.accrual_reverse','donation_intent',i.id,'success',
      jsonb_build_object('redemption_id',p_redemption_id,'reversal_event_id',reversal_event_id));
  end loop;
end $$;
revoke all on function private.reverse_partner_redemption_contributions(uuid) from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 5. Monthly statements
-------------------------------------------------------------------------------
-- As GB-1, except: any positive statement is due on the 10th of the next month.
-- A net credit carries forward. outstanding_minor = everything due so far minus
-- every non-voided payment recorded for a statement month up to this one.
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
      is_due:=total>0;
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
-- 6. What the business sees
-------------------------------------------------------------------------------
-- budget_state: open | warning (80 percent of the month's budget is used or held)
-- | paused (what is left cannot cover one full pledge).
drop function public.partner_giveback_pledges(uuid);
drop function private.partner_giveback_pledges(uuid);
create function private.partner_giveback_pledges(p_organization_id uuid)
returns table(
  commitment_id uuid,offer_id uuid,offer_title text,amount_minor bigint,monthly_cap_minor bigint,
  pledge_percent_bps integer,typical_sale_minor bigint,starts_on date,ends_on date,days_left integer,recipient_name text,
  used_minor bigint,held_minor bigint,remaining_minor bigint,budget_state text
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
    b.used_minor,b.held_minor,b.remaining_minor,
    case when b.remaining_minor<c.amount_minor then 'paused'
      when (b.used_minor+b.held_minor)*100>=c.monthly_cap_minor*80 then 'warning'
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
  used_minor bigint,held_minor bigint,remaining_minor bigint,budget_state text
)
language sql stable security invoker set search_path='' as $$
  select * from private.partner_giveback_pledges(p_organization_id)
$$;
revoke all on function public.partner_giveback_pledges(uuid) from public,anon;
grant execute on function public.partner_giveback_pledges(uuid) to authenticated;

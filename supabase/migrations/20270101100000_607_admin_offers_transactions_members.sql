-- #607 packet A1, slice 2: founder-only data for the admin CRM.
--
--   1. An admin hold on an offer. The business cannot resume it or publish over
--      it until an administrator releases the hold.
--   2. platform_offers: every offer with its state, hold reason and full terms.
--   3. platform_transactions: every claim with its redemption or reversal.
--   4. platform_members and platform_member_pets: accounts, their pets and cards.
--
-- Additive. A hold works like the business's own pause for customers: no new
-- claims, while codes already given out keep working. No existing offer, claim
-- or account is changed, and the lists never return a redemption code.

-------------------------------------------------------------------------------
-- 1. Admin hold
-------------------------------------------------------------------------------
create table private.offer_admin_holds (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  was_live boolean not null,
  held_by uuid not null references auth.users(id) on delete restrict,
  held_at timestamptz not null default now(),
  released_by uuid references auth.users(id) on delete restrict,
  released_at timestamptz,
  release_reason text,
  check ((released_at is null) = (released_by is null) and (released_at is null) = (release_reason is null))
);
create unique index offer_admin_holds_one_open on private.offer_admin_holds(offer_id) where released_at is null;
create index offer_admin_holds_offer_idx on private.offer_admin_holds(offer_id, held_at desc);
create index offer_admin_holds_held_by_idx on private.offer_admin_holds(held_by);
create index offer_admin_holds_released_by_idx on private.offer_admin_holds(released_by);
alter table private.offer_admin_holds enable row level security;
revoke all on private.offer_admin_holds from public, anon, authenticated;

-- One rule for every way an offer can become live: resume, publish a new
-- version, or approval of a held draft. The business reads this message.
create function private.a1_guard_offer_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text;
begin
  select h.reason into v_reason from private.offer_admin_holds h where h.offer_id = new.id and h.released_at is null;
  if found then
    raise exception 'Shelter Pawtners put this offer on hold: %. Contact support to have it checked.', rtrim(v_reason, '. ')
      using errcode = '23514', hint = 'offer_on_hold';
  end if;
  return new;
end $$;
revoke all on function private.a1_guard_offer_hold() from public, anon, authenticated;
create trigger offers_admin_hold_guard before update on public.offers
  for each row when (new.status = 'active') execute function private.a1_guard_offer_hold();

create function public.platform_hold_offer(p_offer_id uuid, p_reason text)
returns table(offer_id uuid, offer_status text, on_hold boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_offer public.offers;
  v_live boolean;
begin
  -- Same lock order as publishing and pausing: offer, then version.
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'Offer not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from private.offer_admin_holds h where h.offer_id = v_offer.id and h.released_at is null) then
    raise exception 'This offer is already on hold' using errcode = '23514', hint = 'already_on_hold';
  end if;
  if v_offer.status not in ('active', 'suspended') then
    raise exception 'Only a live or paused offer can be put on hold' using errcode = '23514', hint = 'not_live';
  end if;
  v_live := v_offer.status = 'active';
  if v_live then
    update public.offer_versions v set status = 'paused'
    where v.id = v_offer.current_version_id and v.status in ('published', 'scheduled');
    update public.offers o set status = 'suspended', suspended_at = now(), updated_at = now() where o.id = v_offer.id;
  end if;
  insert into private.offer_admin_holds(offer_id, reason, was_live, held_by) values (v_offer.id, v_reason, v_live, v_uid);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'offer.admin_hold', 'offer', v_offer.id, 'success',
          jsonb_build_object('organization_id', v_offer.organization_id, 'version_id', v_offer.current_version_id,
                             'was_live', v_live, 'reason', v_reason));
  return query select v_offer.id, 'suspended'::text, true;
end $$;
comment on function public.platform_hold_offer(uuid, text) is
  '#607: an administrator stops an offer. The business sees the reason and cannot resume it. Codes already given out keep working.';

create function public.platform_release_offer_hold(p_offer_id uuid, p_reason text)
returns table(offer_id uuid, offer_status text, on_hold boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_offer public.offers;
  v_hold private.offer_admin_holds;
begin
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null then
    raise exception 'Offer not found' using errcode = 'P0002';
  end if;
  update private.offer_admin_holds h set released_by = v_uid, released_at = now(), release_reason = v_reason
  where h.offer_id = v_offer.id and h.released_at is null returning h.* into v_hold;
  if v_hold.id is null then
    raise exception 'This offer is not on hold' using errcode = '23514', hint = 'not_on_hold';
  end if;
  -- Back to how it was: an offer the business had paused, or ended during the
  -- hold, stays that way.
  if v_hold.was_live and v_offer.status = 'suspended' then
    update public.offer_versions v
    set status = case when v.starts_at is not null and v.starts_at > now() then 'scheduled' else 'published' end
    where v.id = v_offer.current_version_id and v.status = 'paused';
    update public.offers o set status = 'active', suspended_at = null, updated_at = now()
    where o.id = v_offer.id returning o.* into v_offer;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'offer.admin_hold_release', 'offer', v_offer.id, 'success',
          jsonb_build_object('organization_id', v_offer.organization_id, 'hold_id', v_hold.id,
                             'to', v_offer.status, 'reason', v_reason));
  return query select v_offer.id, v_offer.status::text, false;
end $$;
comment on function public.platform_release_offer_hold(uuid, text) is
  '#607: an administrator ends a hold. The offer is live again only if it was live when the hold began.';

-- BA-1's decision. Only the check for an admin hold is new: without it the
-- message would wrongly say that the business paused the offer.
create or replace function public.platform_review_held_offer(p_hold_id uuid, p_decision text, p_reason text)
returns table(offer_id uuid, hold_status text, version_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
  v_hold private.offer_screening_holds;
  v_version public.offer_versions;
  v_live text;
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject' using errcode = '22023';
  end if;
  select h.* into v_hold from private.offer_screening_holds h where h.id = p_hold_id;
  if v_hold.id is null then
    raise exception 'Held offer not found' using errcode = 'P0002';
  end if;
  -- Same lock order as publishing: offer, version, hold. This also refuses a
  -- draft that changed after it was held, and a business that is not active.
  v_version := private.db1a_lock_draft(v_hold.offer_version_id, v_hold.draft_revision);
  select h.* into v_hold from private.offer_screening_holds h where h.id = p_hold_id for update;
  if v_hold.status <> 'held' then
    raise exception 'This offer is already %', v_hold.status using errcode = '23514', hint = 'already_decided';
  end if;
  if p_decision = 'approve' then
    if exists (select 1 from private.offer_admin_holds a where a.offer_id = v_version.offer_id and a.released_at is null) then
      raise exception 'This offer is on hold. Release the hold before you approve the change.'
        using errcode = '23514', hint = 'offer_on_hold';
    end if;
    if exists (select 1 from public.offers o where o.id = v_version.offer_id and o.status = 'suspended') then
      raise exception 'The business paused this offer. It can be approved after they resume it.'
        using errcode = '23514', hint = 'offer_paused';
    end if;
    perform private.ba1_assert_offer_ready(v_version);
    select l.version_status into v_live from private.ba1_make_offer_live(v_version, v_uid) l;
  end if;
  update private.offer_screening_holds h
  set status = case p_decision when 'approve' then 'approved' else 'rejected' end,
      decided_by = v_uid, decided_at = now(), decision_reason = v_reason
  where h.id = v_hold.id returning h.* into v_hold;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.hold_' || p_decision, 'offer', v_version.offer_id, v_hold.status,
          jsonb_build_object('hold_id', v_hold.id, 'version_id', v_version.id, 'flags', v_hold.flags, 'reason', v_reason));
  return query select v_version.offer_id, v_hold.status, v_live;
end $$;

revoke all on function public.platform_review_held_offer(uuid, text, text) from public, anon;
grant execute on function public.platform_review_held_offer(uuid, text, text) to authenticated;

-------------------------------------------------------------------------------
-- 2. Offers
-------------------------------------------------------------------------------
-- state: draft | in_review | sent_back | scheduled | live | paused | on_hold | ended.
-- The terms shown are the current version's. review_hold_id is the id to pass to
-- platform_review_held_offer, also when a live offer has a change in review.
create function public.platform_offers(p_organization_id uuid default null, p_offer_id uuid default null,
                                       p_state text default null, p_query text default null,
                                       p_limit integer default 50, p_offset integer default 0)
returns table(offer_id uuid, offer_version_id uuid, organization_id uuid, business_name text, organization_status text,
              market_side text, title text, state text, starts_at timestamptz, ends_at timestamptz, published_at timestamptz,
              hold_reason text, held_at timestamptz, held_by_name text, review_hold_id uuid,
              claimed_count integer, redeemed_count integer, remaining_count integer,
              summary text, details text, terms text, redemption_instructions text, disclosure text, destination_url text,
              image_path text, scope_names text[], standard_benefit jsonb, certified_benefit jsonb,
              created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if p_state is not null and p_state not in ('draft', 'in_review', 'sent_back', 'scheduled', 'live', 'paused', 'on_hold', 'ended') then
    raise exception 'Unknown offer state' using errcode = '22023';
  end if;
  return query
  with listed as (
    select o.id, o.created_at, o.current_version_id, g.id as org_id, g.public_name, g.status::text as org_status,
           o.market_side, coalesce(v.title, o.title) as title, v.availability_limit, v.starts_at, v.ends_at, v.published_at,
           a.reason, a.held_at, a.held_by, s.id as review_id,
           case
             when o.status = 'expired' then 'ended'
             when a.id is not null then 'on_hold'
             when o.status in ('active', 'suspended') and v.ends_at <= now() then 'ended'
             when o.status = 'suspended' then 'paused'
             when o.status = 'active' and v.starts_at > now() then 'scheduled'
             when o.status = 'active' then 'live'
             when s.status = 'held' then 'in_review'
             when s.status = 'rejected' then 'sent_back'
             else 'draft'
           end as state,
           s.status as review_status
    from public.offers o
    join public.organizations g on g.id = o.organization_id
    left join public.offer_versions v on v.id = o.current_version_id
    left join private.offer_admin_holds a on a.offer_id = o.id and a.released_at is null
    left join lateral (
      select h.id, h.status from private.offer_screening_holds h
      join public.offer_versions d on d.id = h.offer_version_id and d.draft_revision = h.draft_revision and d.status = 'draft'
      where d.offer_id = o.id and h.status in ('held', 'rejected')
      order by h.submitted_at desc, h.id limit 1) s on true
    where not o.is_demo and private.crm_is_partner(g)
      and (p_organization_id is null or g.id = p_organization_id)
      and (p_offer_id is null or o.id = p_offer_id)
  ), page as (
    select l.*, count(*) over () as total from listed l
    where (p_state is null or l.state = p_state)
      and (nullif(btrim(p_query), '') is null
           or strpos(lower(l.title || ' ' || l.public_name), lower(btrim(p_query))) > 0)
    order by l.created_at desc, l.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.current_version_id, l.org_id, l.public_name, l.org_status, l.market_side, l.title, l.state,
         l.starts_at, l.ends_at, l.published_at, l.reason, l.held_at, nullif(btrim(w.full_name), ''),
         case when l.review_status = 'held' then l.review_id end,
         (select count(*) from public.offer_claims c where c.offer_id = l.id and c.status <> 'cancelled')::integer,
         (select count(*) from public.redemptions r where r.offer_id = l.id and r.status in ('confirmed', 'disputed'))::integer,
         private.ro09_remaining(l.id, l.availability_limit),
         p.summary, p.details, p.terms, p.redemption_instructions, p.disclosure, p.destination_url, p.image_path,
         array_remove(p.scope_group_name || p.scope_item_names, null), p.standard_benefit, p.certified_benefit,
         l.created_at, l.total
  from page l
  left join public.profiles w on w.id = l.held_by
  left join lateral private.db1a_offer_projection(l.current_version_id) p on true
  order by l.created_at desc, l.id;
end $$;
comment on function public.platform_offers(uuid, uuid, text, text, integer, integer) is
  '#607: every partner offer for an administrator, newest first, at most 100 a page. Pass p_offer_id for one record.';

-------------------------------------------------------------------------------
-- 3. Transactions
-------------------------------------------------------------------------------
-- One row per claim, newest first, with the redemption when there is one.
-- state: claimed | redeemed | reversed | disputed | expired | cancelled, as in
-- business_offer_claims. member_id is null when no Guardian made the claim.
create function public.platform_transactions(p_organization_id uuid default null, p_offer_id uuid default null,
                                             p_member_id uuid default null, p_state text default null,
                                             p_from date default null, p_to date default null,
                                             p_limit integer default 50, p_offset integer default 0)
returns table(claim_id uuid, redemption_id uuid, offer_id uuid, offer_title text, organization_id uuid, business_name text,
              member_id uuid, member_name text, pet_id uuid, pet_name text, tier_applied text,
              state text, claimed_at timestamptz, expires_at timestamptz,
              redeemed_at timestamptz, redeemed_by_name text, redemption_method text,
              retail_amount_minor bigint, paid_amount_minor bigint, currency_code text,
              reversed_at timestamptz, reversal_reason text, can_reverse boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if p_state is not null and p_state not in ('claimed', 'redeemed', 'reversed', 'disputed', 'expired', 'cancelled') then
    raise exception 'Unknown transaction state' using errcode = '22023';
  end if;
  return query
  with listed as (
    select c.id, c.offer_id, c.guardian_id, c.pet_id, c.claimed_at, least(c.expires_at, v.ends_at) as closes_at,
           v.title, g.id as org_id, g.public_name,
           r.id as redemption_id, r.status as redemption_status, r.confirmed_at, r.confirmed_by, r.verification_method,
           r.retail_amount_minor, r.paid_amount_minor, r.currency_code,
           case
             when r.status = 'confirmed' then 'redeemed'
             when r.status in ('reversed', 'disputed') then r.status
             when c.status = 'utilized' then 'redeemed'
             when c.status = 'cancelled' then 'cancelled'
             when c.status in ('expired', 'no_show') then 'expired'
             when least(c.expires_at, v.ends_at) <= now() then 'expired'
             else 'claimed'
           end as state
    from public.offer_claims c
    join public.offers o on o.id = c.offer_id
    join public.organizations g on g.id = o.organization_id
    join public.offer_versions v on v.id = c.offer_version_id
    left join lateral (
      select x.* from public.redemptions x where x.claim_id = c.id and x.status <> 'pending'
      order by x.created_at desc, x.id desc limit 1) r on true
    where not c.is_demo and private.crm_is_partner(g)
      and (p_organization_id is null or g.id = p_organization_id)
      and (p_offer_id is null or c.offer_id = p_offer_id)
      and (p_member_id is null or c.guardian_id = p_member_id)
      -- Whole days in Detroit, both ends included, by the day of the claim.
      and (p_from is null or c.claimed_at >= p_from::timestamp at time zone 'America/Detroit')
      and (p_to is null or c.claimed_at < (p_to + 1)::timestamp at time zone 'America/Detroit')
  ), page as (
    select l.*, count(*) over () as total from listed l
    where p_state is null or l.state = p_state
    order by l.claimed_at desc, l.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.redemption_id, l.offer_id, l.title, l.org_id, l.public_name,
         l.guardian_id, nullif(btrim(m.full_name), ''), l.pet_id, t.name, e.tier_applied,
         l.state, l.claimed_at, l.closes_at,
         l.confirmed_at, nullif(btrim(s.full_name), ''), l.verification_method,
         l.retail_amount_minor, l.paid_amount_minor, l.currency_code::text,
         ev.created_at, ev.reason, coalesce(l.redemption_status = 'confirmed', false), l.total
  from page l
  left join public.profiles m on m.id = l.guardian_id
  left join public.pets t on t.id = l.pet_id
  left join public.profiles s on s.id = l.confirmed_by
  left join public.offer_claim_evidence_snapshots e on e.claim_id = l.id
  left join lateral (
    select x.created_at, x.reason from public.redemption_events x
    where x.redemption_id = l.redemption_id and x.event_type = 'reversed' order by x.id desc limit 1) ev on true
  order by l.claimed_at desc, l.id;
end $$;
comment on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) is
  '#607: every claim and its redemption for an administrator, newest first, at most 100 a page. Never returns a code.';

-------------------------------------------------------------------------------
-- 4. Members
-------------------------------------------------------------------------------
create function public.platform_members(p_query text default null, p_member_id uuid default null,
                                        p_limit integer default 50, p_offset integer default 0)
returns table(member_id uuid, full_name text, email text, email_confirmed boolean, joined_at timestamptz,
              last_sign_in_at timestamptz, is_admin boolean, organization_names text[], pet_count integer,
              sheltercard_count integer, claimed_count integer, redeemed_count integer, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with page as (
    select p.id, nullif(btrim(p.full_name), '') as name, u.email::text as email, u.email_confirmed_at,
           u.created_at, u.last_sign_in_at, count(*) over () as total
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.deleted_at is null
      and (p_member_id is null or p.id = p_member_id)
      and (nullif(btrim(p_query), '') is null
           or strpos(lower(concat_ws(' ', p.full_name, u.email)), lower(btrim(p_query))) > 0)
    order by u.created_at desc, p.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select l.id, l.name, l.email, l.email_confirmed_at is not null, l.created_at, l.last_sign_in_at,
         exists (select 1 from public.user_roles a where a.user_id = l.id and a.role_code = 'platform_admin' and a.revoked_at is null),
         array(select g.public_name from public.organization_memberships m join public.organizations g on g.id = m.organization_id
               where m.user_id = l.id and m.status = 'active' and not g.is_demo order by g.public_name, g.id),
         k.pets, k.cards,
         (select count(*) from public.offer_claims c where c.guardian_id = l.id and c.status <> 'cancelled' and not c.is_demo)::integer,
         (select count(*) from public.redemptions r where r.guardian_id = l.id and r.status in ('confirmed', 'disputed') and not r.is_demo)::integer,
         l.total
  from page l
  cross join lateral (
    select count(*)::integer as pets,
           count(*) filter (where exists (select 1 from public.pawsport_certificates c
             where c.pet_id = t.id and not c.is_demo and private.s1_certificate_stands(c)))::integer as cards
    from public.guardianships s join public.pets t on t.id = s.pet_id
    where s.guardian_id = l.id and s.status = 'active' and not t.is_demo) k
  order by l.created_at desc, l.id;
end $$;
comment on function public.platform_members(text, uuid, integer, integer) is
  '#607: accounts for an administrator, newest first, at most 100 a page. Search matches name or email. No phone or address.';

-- The pets a member looks after now, with the card that stands. No microchip,
-- health or report card data.
create function public.platform_member_pets(p_member_id uuid)
returns table(pet_id uuid, pet_name text, species text, breed text, relationship text, guardian_since timestamptz,
              life_status text, record_status text, certificate_code text, shelter_name text, card_issued_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if not exists (select 1 from public.profiles p where p.id = p_member_id) then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  return query
  select t.id, t.name, t.species, t.breed, s.relationship, s.started_at, t.life_status, t.record_status,
         k.certificate_code, k.shelter_name, k.issued_at
  from public.guardianships s
  join public.pets t on t.id = s.pet_id
  left join lateral (
    select c.certificate_code, c.shelter_name, c.issued_at from public.pawsport_certificates c
    where c.pet_id = t.id and not c.is_demo and private.s1_certificate_stands(c)
    order by c.issued_at desc, c.id limit 1) k on true
  where s.guardian_id = p_member_id and s.status = 'active' and not t.is_demo
  order by t.name, t.id
  limit 200;
end $$;
comment on function public.platform_member_pets(uuid) is '#607: a member''s current pets and ShelterCARDs for an administrator.';

revoke all on function public.platform_hold_offer(uuid, text) from public, anon;
grant execute on function public.platform_hold_offer(uuid, text) to authenticated;
revoke all on function public.platform_release_offer_hold(uuid, text) from public, anon;
grant execute on function public.platform_release_offer_hold(uuid, text) to authenticated;
revoke all on function public.platform_offers(uuid, uuid, text, text, integer, integer) from public, anon;
grant execute on function public.platform_offers(uuid, uuid, text, text, integer, integer) to authenticated;
revoke all on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) from public, anon;
grant execute on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer) to authenticated;
revoke all on function public.platform_members(text, uuid, integer, integer) from public, anon;
grant execute on function public.platform_members(text, uuid, integer, integer) to authenticated;
revoke all on function public.platform_member_pets(uuid) from public, anon;
grant execute on function public.platform_member_pets(uuid) to authenticated;

-- #862 packet 4: direct offers, switched off.
--
-- A business sends one of its own live offers to one listed pet or to a group,
-- such as dogs in Royal Oak. The offer waits on the pet's card.
--   1. A master switch and a stop for one business. Empty means off. The first
--      opening is a reviewed SQL step after owner approval.
--   2. Sends, deliveries, and the Guardians' stops and reports.
--   3. Who can be reached: one direct offer from a business to a pet in 15 days.
--   4. The business: reach, send and results, as totals. It never learns who
--      the Guardian is or which pets take no offers.
--   5. The Guardian: the offers, one notice a day, stop and report.
--   6. Administrators.
--
-- Claims go through claim_structured_offer as before. No free text, no price
-- and no email here. Additive, except one trigger on private.shelter_pets.
-- Rollback: drop the objects below and that trigger.

-------------------------------------------------------------------------------
-- 1. Switches
-------------------------------------------------------------------------------
create table private.direct_offer_switch (
  id bigint generated always as identity primary key,
  is_open boolean not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  set_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index direct_offer_switch_set_by on private.direct_offer_switch(set_by);
create trigger direct_offer_switch_append_only before update or delete on private.direct_offer_switch
  for each row execute function private.block_all_mutation();
comment on table private.direct_offer_switch is
  '#862: newest row decides; empty means off. The first opening needs owner approval, cited in reason. No API can write it.';

create function public.direct_offers_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.is_open from private.direct_offer_switch s order by s.id desc limit 1), false)
$$;

create table private.direct_offer_business_stops (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  stopped_by uuid references public.profiles(id) on delete set null,
  stopped_at timestamptz not null default clock_timestamp()
);
create index direct_offer_business_stops_by on private.direct_offer_business_stops(stopped_by);

-------------------------------------------------------------------------------
-- 2. Sends, deliveries, stops and reports
-------------------------------------------------------------------------------
create table private.direct_offer_sends (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  sent_by uuid references public.profiles(id) on delete set null,
  request_id uuid not null,
  -- One listed pet, or a group. Null type or city means any.
  target_listing_id uuid,
  target_name text,
  target_type text check (target_type in ('dog', 'cat', 'rabbit', 'other')),
  target_city text,
  -- Pets the business is told it reached. Below five it is told only that.
  reached_count integer not null check (reached_count >= 0),
  sent_at timestamptz not null default clock_timestamp(),
  unique (organization_id, request_id),
  check (target_listing_id is null or (target_type is null and target_city is null)),
  check (target_listing_id is not null or target_name is null)
);
create index direct_offer_sends_org on private.direct_offer_sends(organization_id, sent_at desc);
create index direct_offer_sends_offer on private.direct_offer_sends(offer_id);
create index direct_offer_sends_by on private.direct_offer_sends(sent_by);

create table private.direct_offer_deliveries (
  id uuid primary key default gen_random_uuid(),
  send_id uuid not null references private.direct_offer_sends(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  delivered_at timestamptz not null default clock_timestamp(),
  opened_at timestamptz
);
create index direct_offer_deliveries_send on private.direct_offer_deliveries(send_id);
create index direct_offer_deliveries_org_pet on private.direct_offer_deliveries(organization_id, pet_id, delivered_at desc);
create index direct_offer_deliveries_pet on private.direct_offer_deliveries(pet_id, delivered_at desc);
create index direct_offer_deliveries_offer_pet on private.direct_offer_deliveries(offer_id, pet_id, delivered_at);

-- "Stop offers from this business", for every pet of that Guardian.
create table private.direct_offer_guardian_stops (
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stopped_at timestamptz not null default clock_timestamp(),
  primary key (guardian_id, organization_id)
);
create index direct_offer_guardian_stops_org on private.direct_offer_guardian_stops(organization_id);

create table private.direct_offer_reports (
  delivery_id uuid not null references private.direct_offer_deliveries(id) on delete cascade,
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  primary key (delivery_id, guardian_id)
);
create index direct_offer_reports_guardian on private.direct_offer_reports(guardian_id);
create index direct_offer_reports_ticket on private.direct_offer_reports(ticket_id);

-- When each Guardian last closed the notice.
create table private.direct_offer_notice_seen (
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null
);

do $$
declare t text;
begin
  foreach t in array array['switch', 'business_stops', 'sends', 'deliveries', 'guardian_stops', 'reports', 'notice_seen'] loop
    execute format('alter table private.direct_offer_%s enable row level security', t);
    execute format('revoke all on private.direct_offer_%s from public, anon, authenticated', t);
  end loop;
end $$;
comment on table private.direct_offer_deliveries is
  '#862: a direct offer on one pet''s card. RPCs only. A business never reads this table: it would show which pets take offers.';

-- An adopter who joins can link a pet they already had. The shelter's entry
-- retires, so the offers waiting on it move to the Guardian's pet.
create function private.do_pet_linked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.direct_offer_deliveries d set pet_id = new.pet_id where d.pet_id = old.pet_id;
  return null;
end $$;
create trigger shelter_pets_direct_offers after update of pet_id on private.shelter_pets
  for each row when (old.pet_id is not null and new.pet_id is not null and old.pet_id is distinct from new.pet_id)
  execute function private.do_pet_linked();

-------------------------------------------------------------------------------
-- 3. Who can send, and who can be reached
-------------------------------------------------------------------------------
-- Why this business cannot send now, or null.
create function private.do_refusal(p_organization_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not public.direct_offers_open() then 'closed'
    when o.id is null or not private.ba1_is_business(o) or o.is_demo or o.status <> 'active' then 'not_approved'
    when not exists (select 1 from private.organization_terms_acceptances a where a.organization_id = o.id) then 'terms_required'
    when exists (select 1 from private.direct_offer_business_stops s where s.organization_id = o.id) then 'stopped'
  end
  from (select 1) one left join public.organizations o on o.id = p_organization_id
$$;

-- Checks the person, the business and the offer, and returns the offer.
create function private.do_sendable_offer(p_organization_id uuid, p_offer_id uuid) returns public.offers
language plpgsql stable security definer set search_path = '' as $$
declare
  v_refusal text;
  v_offer public.offers;
  v_version public.offer_versions;
  v_limit text;
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  v_refusal := private.do_refusal(p_organization_id);
  if v_refusal is not null then
    raise exception 'This business cannot send direct offers now' using errcode = '23514', hint = v_refusal;
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id and o.organization_id = p_organization_id;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id;
  if v_offer.id is null or v_offer.market_side <> 'pets' or not private.if05_offer_open(v_offer, v_version)
     or private.m1_offer_demo_state(v_offer.id) then
    raise exception 'Choose one of your live pet offers' using errcode = '23514', hint = 'offer_not_live';
  end if;
  v_limit := private.ro09_limit_reached(v_offer, v_version, null, null);
  if v_limit is not null then
    raise exception 'This offer has reached its limit' using errcode = '23514', hint = v_limit;
  end if;
  return v_offer;
end $$;

-- The pets a send reaches. fresh: gets the offer now. A pet that had one from
-- this business in the last 15 days gets nothing, but still counts in the total
-- if it came from a send that reached fewer than five: otherwise a small send
-- followed by a larger one would show whether that small group takes offers.
create function private.do_reach(p_offer public.offers, p_listing_id uuid, p_type text, p_city text)
returns table(pet_id uuid, fresh boolean, counted boolean)
language sql stable security definer set search_path = '' as $$
  select k.pet_id, r.sends is null, coalesce(r.small_only, true)
  from private.pd_known() k
  join private.pet_directory_settings d on d.pet_id = k.pet_id
  left join public.guardianships g on g.pet_id = k.pet_id and g.relationship = 'primary' and g.ended_at is null
  cross join lateral (
    select nullif(count(*), 0) as sends, bool_and(s.reached_count < 5) as small_only
    from private.direct_offer_deliveries x join private.direct_offer_sends s on s.id = x.send_id
    where x.organization_id = p_offer.organization_id and x.pet_id = k.pet_id
      and x.delivered_at > now() - interval '15 days') r
  where d.direct_offers and not k.adoptable
    and (p_listing_id is null or k.listing_id = p_listing_id)
    and (p_type is null or k.pet_type = p_type)
    and (p_city is null or lower(k.city) = lower(p_city))
    and not exists (select 1 from public.guardianships b
                    join private.direct_offer_guardian_stops t on t.guardian_id = b.guardian_id
                    where b.pet_id = k.pet_id and b.ended_at is null and t.organization_id = p_offer.organization_id)
    -- The Guardian could use it. Unknown until an adopter joins.
    and (k.waiting or (select c.tier is not null
                       from private.if05_choose_tier(p_offer, p_offer.current_version_id, k.pet_id, g.guardian_id) c))
$$;

-- Reads {"listing_id"} or {"pet_type", "city"}. An empty group means every pet.
create function private.do_target(p_target jsonb, out listing_id uuid, out pet_name text, out pet_type text, out city text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.p1_only_keys(p_target, array['listing_id', 'pet_type', 'city']);
  if p_target ->> 'listing_id' is not null then
    if p_target ->> 'pet_type' is not null or p_target ->> 'city' is not null then
      raise exception 'Choose one pet or a group, not both' using errcode = '22023';
    end if;
    -- The same answer for every pet that is not in the directory now.
    select l.listing_id, l.pet_name into listing_id, pet_name from private.pd_listed() l
    where l.listing_id::text = p_target ->> 'listing_id' and not l.adoptable and public.pet_directory_open();
    if listing_id is null then
      raise exception 'This pet is not in the directory' using errcode = 'P0002', hint = 'not_listed';
    end if;
    return;
  end if;
  pet_type := nullif(p_target ->> 'pet_type', '');
  if pet_type not in ('dog', 'cat', 'rabbit', 'other') then
    raise exception 'Choose a type from the list' using errcode = '22023';
  end if;
  if nullif(btrim(p_target ->> 'city'), '') is not null then
    city := private.pd_city(p_target ->> 'city');
    if city is null then
      raise exception 'Choose a city from the list' using errcode = '22023';
    end if;
  end if;
end $$;

-------------------------------------------------------------------------------
-- 4. The business
-------------------------------------------------------------------------------
create function public.business_direct_offers_status(p_organization_id uuid)
returns table(can_send boolean, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher', 'member']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query select r.code is null and private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher']),
                      r.code
               from (select private.do_refusal(p_organization_id) as code) r;
end $$;

create function public.direct_offer_reach(p_organization_id uuid, p_offer_id uuid, p_target jsonb)
returns table(reached integer, fewer_than_five boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_offer public.offers := private.do_sendable_offer(p_organization_id, p_offer_id);
  v_target record;
  v_count integer;
begin
  select t.* into v_target from private.do_target(p_target) t;
  if v_target.listing_id is null then
    select count(*) filter (where r.counted) into v_count
    from private.do_reach(v_offer, null, v_target.pet_type, v_target.city) r;
  end if;
  return query select case when v_count >= 5 then v_count end, coalesce(v_count, 0) < 5;
end $$;

-- p_request_id makes a repeated click return the first send.
create function public.send_direct_offer(p_organization_id uuid, p_offer_id uuid, p_target jsonb, p_request_id uuid)
returns table(send_id uuid, reached integer, fewer_than_five boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_offer public.offers := private.do_sendable_offer(p_organization_id, p_offer_id);
  v_target record;
  v_send uuid;
  v_count integer;
  v_pets uuid[];
begin
  if p_request_id is null then
    raise exception 'A request id is required' using errcode = '22023';
  end if;
  -- One send at a time for a business, so the 15-day rule holds.
  perform pg_advisory_xact_lock(hashtextextended('direct_offer:' || p_organization_id::text, 0));
  select s.id, s.reached_count into v_send, v_count from private.direct_offer_sends s
  where s.organization_id = p_organization_id and s.request_id = p_request_id;
  if v_send is null then
    select t.* into v_target from private.do_target(p_target) t;
    if (select count(*) from private.direct_offer_sends s
        where s.organization_id = p_organization_id and s.sent_at > now() - interval '1 day') >= 20 then
      raise exception 'Twenty sends a day is the limit' using errcode = 'P0001', hint = 'too_many_sends';
    end if;
    -- Judged by what the business did, never by whether the pet got it.
    if v_target.listing_id is not null and exists (
         select 1 from private.direct_offer_sends s
         where s.organization_id = p_organization_id and s.target_listing_id = v_target.listing_id
           and s.sent_at > now() - interval '15 days') then
      raise exception 'You sent this pet an offer in the last 15 days' using errcode = '23514', hint = 'sent_recently';
    end if;
    select count(*) filter (where r.counted), coalesce(array_agg(r.pet_id) filter (where r.fresh), '{}')
    into v_count, v_pets
    from private.do_reach(v_offer, v_target.listing_id, v_target.pet_type, v_target.city) r;
    insert into private.direct_offer_sends(organization_id, offer_id, sent_by, request_id, target_listing_id, target_name,
                                           target_type, target_city, reached_count)
    values (p_organization_id, v_offer.id, (select auth.uid()), p_request_id, v_target.listing_id, v_target.pet_name,
            v_target.pet_type, v_target.city, v_count)
    returning id into v_send;
    insert into private.direct_offer_deliveries(send_id, organization_id, offer_id, pet_id)
    select v_send, p_organization_id, v_offer.id, x from unnest(v_pets) x;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'direct_offer.sent', 'offer', v_offer.id, 'success',
            jsonb_build_object('organization_id', p_organization_id, 'send_id', v_send,
                               'one_pet', v_target.listing_id is not null, 'pet_type', v_target.pet_type, 'city', v_target.city));
  end if;
  return query select v_send, case when v_count >= 5 then v_count end, v_count < 5;
end $$;

-- Results of each send. Claimed and used repeat what the business already sees
-- in its own claims, so they are exact. A claim counts for the last delivery of
-- that offer to that pet before it.
create function public.business_direct_offer_sends(p_organization_id uuid, p_limit integer default 25, p_offset integer default 0)
returns table(send_id uuid, offer_id uuid, offer_title text, target_name text, one_pet boolean, pet_type text, city text,
              sent_at timestamptz, reached integer, fewer_than_five boolean, opened integer, claimed integer, used integer,
              total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null or p_organization_id is null
     or not private.can_manage_org(p_organization_id, array['owner', 'administrator', 'publisher', 'member']) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
  select s.id, s.offer_id, o.title, s.target_name, s.target_listing_id is not null, s.target_type, s.target_city, s.sent_at,
         case when s.reached_count >= 5 then s.reached_count end, s.reached_count < 5,
         case when s.reached_count >= 5 then r.opened end, r.claimed, r.used, s.total
  from (select x.*, count(*) over () as total from private.direct_offer_sends x
        where x.organization_id = p_organization_id order by x.sent_at desc, x.id
        limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) s
  join public.offers o on o.id = s.offer_id
  cross join lateral (
    select count(*) filter (where d.opened_at is not null)::integer as opened,
           count(*) filter (where c.claimed)::integer as claimed, count(*) filter (where c.used)::integer as used
    from private.direct_offer_deliveries d
    cross join lateral (
      select coalesce(bool_or(true), false) as claimed,
             coalesce(bool_or(exists (select 1 from public.redemptions m
                                      where m.claim_id = c.id and m.status in ('confirmed', 'disputed'))), false) as used
      from public.offer_claims c
      where c.offer_id = d.offer_id and c.pet_id = d.pet_id and c.status <> 'cancelled' and c.claimed_at >= d.delivered_at
        and not exists (select 1 from private.direct_offer_deliveries n
                        where n.offer_id = d.offer_id and n.pet_id = d.pet_id
                          and n.delivered_at > d.delivered_at and n.delivered_at <= c.claimed_at)) c
    where d.send_id = s.id) r
  order by s.sent_at desc, s.id;
end $$;

-------------------------------------------------------------------------------
-- 5. The Guardian
-------------------------------------------------------------------------------
-- The deliveries this Guardian may see now: on their pets, still open, not
-- stopped. An offer sent to an earlier home stays with that home. One sent
-- before the pet had a Guardian was waiting for the first who joined.
create function private.do_visible(p_guardian_id uuid) returns setof private.direct_offer_deliveries
language sql stable security definer set search_path = '' as $$
  select d.*
  from public.guardianships g
  join public.pets p on p.id = g.pet_id
  join private.pet_directory_settings t on t.pet_id = p.id
  join private.direct_offer_deliveries d on d.pet_id = p.id
  join public.offers o on o.id = d.offer_id
  join public.offer_versions v on v.id = o.current_version_id
  where g.guardian_id = p_guardian_id and g.status = 'active' and g.ended_at is null
    and g.relationship in ('primary', 'co_guardian')
    and p.life_status = 'living' and p.record_status = 'active'
    and t.direct_offers and public.direct_offers_open() and private.if05_offer_open(o, v)
    and not exists (select 1 from private.direct_offer_business_stops s where s.organization_id = d.organization_id)
    and not exists (select 1 from public.guardianships b join private.direct_offer_guardian_stops s on s.guardian_id = b.guardian_id
                    where b.pet_id = p.id and b.ended_at is null and s.organization_id = d.organization_id)
    and (not exists (select 1 from public.guardianships h
                     where h.pet_id = p.id and h.relationship = 'primary'
                       and h.started_at <= d.delivered_at and h.ended_at > d.delivered_at)
         or exists (select 1 from public.guardianships h
                    join public.guardianships n on n.pet_id = h.pet_id and n.guardian_id = h.guardian_id and n.ended_at is null
                    where h.pet_id = p.id and h.started_at <= d.delivered_at
                      and coalesce(h.ended_at, 'infinity') > d.delivered_at))
$$;

create function private.do_my_delivery(p_delivery_id uuid) returns private.direct_offer_deliveries
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row private.direct_offer_deliveries;
begin
  select d.* into v_row from private.do_visible((select auth.uid())) d where d.id = p_delivery_id;
  if v_row.id is null then
    raise exception 'Offer not found' using errcode = 'P0002';
  end if;
  return v_row;
end $$;

-- Newest first. When a business sent the same offer again, the newest stands.
create function public.my_direct_offers(p_pet_id uuid default null)
returns table(delivery_id uuid, pet_id uuid, pet_name text, organization_id uuid, business_name text, business_logo_path text,
              offer_id uuid, offer_version_id uuid, title text, summary text, ends_at timestamptz, open_ended boolean,
              tier text, benefit jsonb, claimable boolean, reason text, limit_reached text, open_claim_id uuid,
              delivered_at timestamptz, opened_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.id, p.id, p.name, d.organization_id, pr.business_name, private.public_business_logo_path(g.id, g.logo_path),
         d.offer_id, v.id, pr.title, pr.summary, pr.ends_at, pr.open_ended,
         ch.tier, case when ch.tier is not null then private.db1a_benefit_json(v.id, ch.tier) end,
         ch.tier is not null and l.reached is null, ch.reason, l.reached,
         (select c.id from public.offer_claims c
          where c.offer_id = d.offer_id and c.pet_id = d.pet_id and c.guardian_id = (select auth.uid())
            and c.status in ('claimed', 'reserved') and c.expires_at > now() order by c.claimed_at desc, c.id limit 1),
         d.delivered_at, d.opened_at
  from (select distinct on (x.pet_id, x.offer_id) x.* from private.do_visible((select auth.uid())) x
        where p_pet_id is null or x.pet_id = p_pet_id
        order by x.pet_id, x.offer_id, x.delivered_at desc) d
  join public.pets p on p.id = d.pet_id
  join public.offers o on o.id = d.offer_id
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = d.organization_id
  cross join lateral private.db1a_offer_projection(v.id) pr
  cross join lateral private.if05_choose_tier(o, v.id, p.id, (select auth.uid())) ch
  cross join lateral (select private.ro09_limit_reached(o, v, (select auth.uid()), p.id) as reached) l
  order by d.delivered_at desc, d.id
  limit 200
$$;

-- One notice a day: a row for each pet with offers since the last notice was
-- closed. Offers that arrive after it was closed wait for the next day.
create function public.my_direct_offer_notice()
returns table(pet_id uuid, pet_name text, offer_count integer, business_names text[], latest_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, count(distinct d.offer_id)::integer, array_agg(distinct g.public_name), max(d.delivered_at)
  from private.do_visible((select auth.uid())) d
  join public.pets p on p.id = d.pet_id
  join public.organizations g on g.id = d.organization_id
  left join private.direct_offer_notice_seen s on s.guardian_id = (select auth.uid())
  where d.opened_at is null
    and (s.seen_at is null or (d.delivered_at > s.seen_at
         and (s.seen_at at time zone 'America/Detroit')::date < (now() at time zone 'America/Detroit')::date))
  group by p.id, p.name
  order by max(d.delivered_at) desc, p.id
$$;

create function public.mark_direct_offer_notice_seen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into private.direct_offer_notice_seen(guardian_id, seen_at) values ((select auth.uid()), clock_timestamp())
  on conflict (guardian_id) do update set seen_at = excluded.seen_at;
end $$;

create function public.open_direct_offer(p_delivery_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row private.direct_offer_deliveries := private.do_my_delivery(p_delivery_id);
begin
  update private.direct_offer_deliveries d set opened_at = clock_timestamp() where d.id = v_row.id and d.opened_at is null;
end $$;

-- Applies to every pet of this Guardian. A Guardian can stop only a business
-- that sent one of their pets an offer, and can allow it again.
create function public.set_direct_offers_from(p_organization_id uuid, p_allowed boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_allowed is null then
    raise exception 'Choose stop or allow' using errcode = '22023';
  end if;
  if p_allowed then
    delete from private.direct_offer_guardian_stops s where s.guardian_id = v_uid and s.organization_id = p_organization_id;
  else
    if not exists (select 1 from private.do_visible(v_uid) d where d.organization_id = p_organization_id)
       and not exists (select 1 from private.direct_offer_guardian_stops s
                       where s.guardian_id = v_uid and s.organization_id = p_organization_id) then
      raise exception 'Offer not found' using errcode = 'P0002';
    end if;
    insert into private.direct_offer_guardian_stops(guardian_id, organization_id) values (v_uid, p_organization_id)
    on conflict do nothing;
  end if;
  return p_allowed;
end $$;

create function public.my_stopped_direct_offer_businesses()
returns table(organization_id uuid, business_name text, stopped_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.organization_id, o.public_name, s.stopped_at
  from private.direct_offer_guardian_stops s join public.organizations o on o.id = s.organization_id
  where s.guardian_id = (select auth.uid()) order by o.public_name, o.id
$$;

-- Opens a support case. A second report of the same delivery returns the first.
create function public.report_direct_offer(p_delivery_id uuid, p_reason text, p_note text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_row private.direct_offer_deliveries := private.do_my_delivery(p_delivery_id);
  v_label text := case p_reason when 'misleading' then 'Misleading' when 'inappropriate' then 'Inappropriate'
                    when 'not_honored' then 'The business did not honor it' when 'too_many' then 'Too many offers'
                    when 'other' then 'Something else' end;
  v_note text := nullif(btrim(p_note), '');
  v_code text;
  v_ticket uuid;
begin
  if v_label is null then
    raise exception 'Choose a reason from the list' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'Keep the note under 1,000 characters' using errcode = '22023';
  end if;
  perform 1 from private.direct_offer_deliveries d where d.id = v_row.id for update;
  select t.reference_code into v_code from private.direct_offer_reports r join public.support_tickets t on t.id = r.ticket_id
  where r.delivery_id = v_row.id and r.guardian_id = v_uid;
  if v_code is null then
    insert into public.support_tickets(reporter_id, category, subject, description, related_pet_id, related_organization_id, related_offer_id)
    values (v_uid, 'marketplace_offer', 'Report about a direct offer', concat_ws(E'\n\n', 'Reason: ' || v_label, v_note),
            v_row.pet_id, v_row.organization_id, v_row.offer_id)
    returning id, reference_code into v_ticket, v_code;
    insert into private.direct_offer_reports(delivery_id, guardian_id, ticket_id) values (v_row.id, v_uid, v_ticket);
  end if;
  return v_code;
end $$;

-------------------------------------------------------------------------------
-- 6. Administrators
-------------------------------------------------------------------------------
create function public.platform_set_direct_offers_open(p_open boolean, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
begin
  if p_open is null then
    raise exception 'Choose open or closed' using errcode = '22023';
  end if;
  if p_open and not exists (select 1 from private.direct_offer_switch s where s.is_open) then
    raise exception 'Direct offers have not been released yet' using errcode = '23514', hint = 'not_released';
  end if;
  if p_open is distinct from public.direct_offers_open() then
    insert into private.direct_offer_switch(is_open, reason, set_by) values (p_open, v_reason, v_uid);
  end if;
  return p_open;
end $$;

create function public.platform_set_direct_offer_business(p_organization_id uuid, p_stopped boolean, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
begin
  if p_stopped is null then
    raise exception 'Choose stopped or allowed' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
  if p_stopped then
    insert into private.direct_offer_business_stops(organization_id, reason, stopped_by) values (p_organization_id, v_reason, v_uid)
    on conflict (organization_id) do nothing;
  else
    delete from private.direct_offer_business_stops s where s.organization_id = p_organization_id;
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'direct_offer.business_stopped', 'organization', p_organization_id, 'success',
          jsonb_build_object('stopped', p_stopped, 'reason', v_reason));
  return p_stopped;
end $$;

-- Every business that sent a direct offer or was stopped, most reported first.
create function public.platform_direct_offer_businesses()
returns table(organization_id uuid, business_name text, sends bigint, delivered bigint, guardian_stops bigint, reports bigint,
              last_sent_at timestamptz, stopped boolean, stop_reason text, stopped_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select o.id, o.public_name,
         (select count(*) from private.direct_offer_sends s where s.organization_id = o.id),
         (select count(*) from private.direct_offer_deliveries d where d.organization_id = o.id),
         (select count(*) from private.direct_offer_guardian_stops s where s.organization_id = o.id),
         (select count(*) from private.direct_offer_reports r join private.direct_offer_deliveries d on d.id = r.delivery_id
          where d.organization_id = o.id) as reports,
         (select max(s.sent_at) from private.direct_offer_sends s where s.organization_id = o.id),
         b.organization_id is not null, b.reason, b.stopped_at
  from public.organizations o
  left join private.direct_offer_business_stops b on b.organization_id = o.id
  where b.organization_id is not null or exists (select 1 from private.direct_offer_sends s where s.organization_id = o.id)
  order by reports desc, o.public_name, o.id
  limit 500;
end $$;

-------------------------------------------------------------------------------
-- 7. Grants
-------------------------------------------------------------------------------
revoke all on function private.do_pet_linked(), private.do_refusal(uuid), private.do_sendable_offer(uuid, uuid),
  private.do_reach(public.offers, uuid, text, text), private.do_target(jsonb), private.do_visible(uuid),
  private.do_my_delivery(uuid)
  from public, anon, authenticated;
revoke all on function public.direct_offers_open(), public.business_direct_offers_status(uuid),
  public.direct_offer_reach(uuid, uuid, jsonb), public.send_direct_offer(uuid, uuid, jsonb, uuid),
  public.business_direct_offer_sends(uuid, integer, integer), public.my_direct_offers(uuid),
  public.my_direct_offer_notice(), public.mark_direct_offer_notice_seen(), public.open_direct_offer(uuid),
  public.set_direct_offers_from(uuid, boolean), public.my_stopped_direct_offer_businesses(),
  public.report_direct_offer(uuid, text, text), public.platform_set_direct_offers_open(boolean, text),
  public.platform_set_direct_offer_business(uuid, boolean, text), public.platform_direct_offer_businesses()
  from public, anon, authenticated;
grant execute on function public.direct_offers_open(), public.business_direct_offers_status(uuid),
  public.direct_offer_reach(uuid, uuid, jsonb), public.send_direct_offer(uuid, uuid, jsonb, uuid),
  public.business_direct_offer_sends(uuid, integer, integer), public.my_direct_offers(uuid),
  public.my_direct_offer_notice(), public.mark_direct_offer_notice_seen(), public.open_direct_offer(uuid),
  public.set_direct_offers_from(uuid, boolean), public.my_stopped_direct_offer_businesses(),
  public.report_direct_offer(uuid, text, text), public.platform_set_direct_offers_open(boolean, text),
  public.platform_set_direct_offer_business(uuid, boolean, text), public.platform_direct_offer_businesses()
  to authenticated;

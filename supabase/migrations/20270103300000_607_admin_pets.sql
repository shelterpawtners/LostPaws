-- #607: every pet, for administrators.
--
--   1. platform_pets: one row per pet with its home, ShelterCARD, adoption
--      proof, card use and what needs a look.
--   2. platform_pet_record: the history behind one pet.
--   3. platform_transactions takes a pet, so a record can list its card use.
--
-- Read only. No existing row changes and no money moves. Demo pets are left out.
-- The microchip number is on the single record only, never in the list.

-- A business said a use was wrong and no administrator has decided yet. The same
-- rule as platform_business_report_queue.
create function private.ap_open_dispute(p_redemption_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select e.kind = 'disputed' from public.business_report_events e
                   where e.redemption_id = p_redemption_id and e.kind in ('confirmed', 'disputed')
                   order by e.seq desc limit 1), false)
     and not exists (select 1 from public.business_report_events d
                     where d.redemption_id = p_redemption_id and d.kind in ('dispute_upheld', 'dispute_rejected'))
     and exists (select 1 from public.redemptions r where r.id = p_redemption_id and r.status in ('confirmed', 'disputed'))
$$;
revoke all on function private.ap_open_dispute(uuid) from public, anon, authenticated;

-- A case is about a pet when it names the pet, or a claim made with its card.
create function private.ap_pet_cases(p_pet_id uuid) returns setof public.support_tickets
language sql stable security definer set search_path = '' as $$
  select t.* from public.support_tickets t
  where t.related_pet_id = p_pet_id
     or t.related_claim_id in (select c.id from public.offer_claims c where c.pet_id = p_pet_id)
$$;
revoke all on function private.ap_pet_cases(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 1. The list
-------------------------------------------------------------------------------
-- home: guardian | shelter | none.
-- card_state: active | stopped (issued, but does not stand now) | none.
-- adoption_state: verified | under_review | ended | revoked | waiting (proof sent
-- or asked for, nothing decided) | none.
-- look_reasons: support_open, use_disputed, move_open, rehome_review, proof_waiting, no_home.
create function public.platform_pets(p_query text default null, p_pet_id uuid default null,
                                     p_limit integer default 50, p_offset integer default 0)
returns table(pet_id uuid, pet_name text, species text, breed text, sex text, life_status text, record_status text,
              created_at timestamptz, home text, guardian_id uuid, guardian_name text, guardian_email text,
              guardian_count integer, shelter_organization_id uuid, shelter_name text,
              card_state text, certificate_code text, card_issued_at timestamptz, adoption_state text,
              claimed_count integer, redeemed_count integer, reversed_count integer,
              open_case_count integer, case_count integer, look_reasons text[], total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with listed as (
    select t.id, t.created_at, g.guardian_id, g.name as guardian_name, g.email as guardian_email,
           s.shelter_organization_id as care_org, s.public_name as care_name,
           k.certificate_code, k.issued_at, k.shelter_name as card_shelter, k.shelter_organization_id as card_org, k.stands,
           count(*) over () as total
    from public.pets t
    left join lateral (
      select x.guardian_id, nullif(btrim(p.full_name), '') as name, u.email::text as email
      from public.guardianships x
      left join public.profiles p on p.id = x.guardian_id
      left join auth.users u on u.id = x.guardian_id
      where x.pet_id = t.id and x.status = 'active'
      order by (x.relationship = 'primary') desc, x.started_at, x.id limit 1) g on true
    left join lateral (
      select h.shelter_organization_id, o.public_name from private.shelter_pets h
      join public.organizations o on o.id = h.shelter_organization_id
      where h.pet_id = t.id and h.custody_status = 'in_care' limit 1) s on true
    left join lateral (
      select c.certificate_code, c.issued_at, c.shelter_name, c.shelter_organization_id, private.s1_certificate_stands(c) as stands
      from public.pawsport_certificates c where c.pet_id = t.id and not c.is_demo
      order by private.s1_certificate_stands(c) desc, c.issued_at desc, c.id limit 1) k on true
    where not t.is_demo
      and (p_pet_id is null or t.id = p_pet_id)
      and (nullif(btrim(p_query), '') is null
           or strpos(lower(concat_ws(' ', t.name, t.breed, g.name, g.email, s.public_name, k.shelter_name, k.certificate_code)),
                     lower(btrim(p_query))) > 0)
    order by t.created_at desc, t.id
    limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
  )
  select t.id, t.name, t.species, t.breed, t.sex, t.life_status, t.record_status, t.created_at,
         case when l.guardian_id is not null then 'guardian' when l.care_org is not null then 'shelter' else 'none' end,
         l.guardian_id, l.guardian_name, l.guardian_email,
         (select count(*) from public.guardianships x where x.pet_id = t.id and x.status = 'active')::integer,
         coalesce(l.care_org, l.card_org, a.shelter_organization_id), coalesce(l.care_name, l.card_shelter, a.shelter_name),
         case when l.stands then 'active' when l.certificate_code is not null then 'stopped' else 'none' end,
         l.certificate_code, l.issued_at,
         coalesce(a.record_status, case when w.waiting then 'waiting' else 'none' end),
         uses.claimed, uses.redeemed, uses.reversed, cases.open, cases.total,
         array_remove(array[
           case when cases.open > 0 then 'support_open' end,
           case when uses.disputed > 0 then 'use_disputed' end,
           case when m.requested then 'move_open' end,
           case when m.in_review then 'rehome_review' end,
           case when w.waiting then 'proof_waiting' end,
           case when l.guardian_id is null and l.care_org is null and t.life_status = 'living' and t.record_status = 'active'
                then 'no_home' end], null),
         l.total
  from listed l
  join public.pets t on t.id = l.id
  left join lateral (
    select r.record_status, r.shelter_organization_id, r.shelter_name from public.pet_adoption_records r
    where r.pet_id = l.id and not r.is_demo order by r.verified_at desc, r.id limit 1) a on true
  cross join lateral (
    select exists (select 1 from public.adoption_evidence_reviews e
                   where e.pet_id = l.id and not e.is_demo and e.review_status = 'pending')
        or exists (select 1 from public.adoption_verification_requests q
                   where q.pet_id = l.id and q.status in ('submitted', 'delivery_pending', 'sent', 'viewed', 'more_information_requested'))
           as waiting) w
  cross join lateral (
    select coalesce(bool_or(v.move_status = 'requested'), false) as requested,
           coalesce(bool_or(v.move_status = 'in_review'), false) as in_review
    from private.pet_moves v where v.pet_id = l.id) m
  cross join lateral (
    select (select count(*) from public.offer_claims c where c.pet_id = l.id and c.status <> 'cancelled' and not c.is_demo)::integer as claimed,
           count(*) filter (where r.status in ('confirmed', 'disputed'))::integer as redeemed,
           count(*) filter (where r.status = 'reversed')::integer as reversed,
           count(*) filter (where private.ap_open_dispute(r.id)) as disputed
    from public.redemptions r where r.pet_id = l.id and not r.is_demo) uses
  cross join lateral (
    select count(*) filter (where c.status not in ('resolved', 'closed'))::integer as open, count(*)::integer as total
    from private.ap_pet_cases(l.id) c) cases
  order by l.created_at desc, l.id;
end $$;
revoke all on function public.platform_pets(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.platform_pets(text, uuid, integer, integer) to authenticated;
comment on function public.platform_pets(text, uuid, integer, integer) is
  '#607: every pet for an administrator, newest first, at most 100 a page. No microchip, health or home details.';

-------------------------------------------------------------------------------
-- 2. One pet
-------------------------------------------------------------------------------
create function public.platform_pet_record(p_pet_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.cl04_require_admin();
  if not exists (select 1 from public.pets t where t.id = p_pet_id and not t.is_demo) then
    raise exception 'Pet not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'microchips', coalesce((
      select jsonb_agg(jsonb_build_object('number', x.number, 'state', x.state) order by x.number)
      from (select i.identifier_value as number, i.verification_status as state from public.pet_identifiers i
            where i.pet_id = p_pet_id and i.identifier_type = 'microchip'
            union
            select h.microchip_number, 'shelter_record' from private.shelter_pets h
            where h.pet_id = p_pet_id and h.microchip_number is not null
              and not exists (select 1 from public.pet_identifiers i where i.pet_id = p_pet_id
                                and i.identifier_type = 'microchip' and i.identifier_value = h.microchip_number)) x), '[]'),
    'guardians', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', g.guardian_id, 'name', nullif(btrim(p.full_name), ''), 'email', u.email,
                         'relationship', g.relationship, 'status', g.status, 'started_at', g.started_at,
                         'ended_at', g.ended_at, 'end_reason', g.end_reason)
                       order by (g.status = 'active') desc, g.started_at desc, g.id)
      from public.guardianships g
      left join public.profiles p on p.id = g.guardian_id
      left join auth.users u on u.id = g.guardian_id
      where g.pet_id = p_pet_id), '[]'),
    'shelters', coalesce((
      select jsonb_agg(jsonb_build_object('organization_id', h.shelter_organization_id, 'name', o.public_name,
                         'status', h.custody_status, 'started_at', h.custody_started_at, 'ended_at', h.custody_ended_at,
                         'shelter_reference', h.source_animal_id) order by h.custody_started_at desc, h.id)
      from private.shelter_pets h join public.organizations o on o.id = h.shelter_organization_id
      where h.pet_id = p_pet_id), '[]'),
    'adoptions', coalesce((
      select jsonb_agg(jsonb_build_object('shelter_name', r.shelter_name, 'status', r.record_status, 'path', r.first_verification_path,
                         'adoption_date', r.adoption_date, 'verified_at', r.verified_at, 'reason', r.revoke_reason)
                       order by r.verified_at desc, r.id)
      from public.pet_adoption_records r where r.pet_id = p_pet_id and not r.is_demo), '[]'),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.certificate_code, 'stands', private.s1_certificate_stands(c),
                         'shelter_name', c.shelter_name, 'issued_at', c.issued_at, 'revoked_at', c.revoked_at,
                         'reason', c.revoke_reason) order by c.issued_at desc, c.id)
      from public.pawsport_certificates c where c.pet_id = p_pet_id and not c.is_demo), '[]'),
    'moves', coalesce((
      select jsonb_agg(jsonb_build_object('move_id', m.id, 'kind', m.move_kind, 'status', m.move_status,
                         'shelter_name', o.public_name, 'reason', m.reason, 'requested_at', m.requested_at,
                         'decided_at', m.decided_at, 'note', m.decision_note) order by m.requested_at desc, m.id)
      from private.pet_moves m left join public.organizations o on o.id = m.shelter_organization_id
      where m.pet_id = p_pet_id), '[]'),
    -- What the business reported about a use of this card, and the decision.
    'disputes', coalesce((
      select jsonb_agg(jsonb_build_object('redemption_id', d.redemption_id, 'business_name', d.public_name, 'offer_title', d.title,
                         'note', d.note, 'reported_at', d.created_at, 'open', private.ap_open_dispute(d.redemption_id),
                         'outcome', d.outcome) order by d.created_at desc, d.redemption_id)
      from (select distinct on (e.redemption_id) e.redemption_id, e.note, e.created_at, g.public_name, v.title,
                   (select case x.kind when 'dispute_upheld' then 'upheld' else 'rejected' end
                    from public.business_report_events x where x.redemption_id = e.redemption_id
                      and x.kind in ('dispute_upheld', 'dispute_rejected') order by x.seq desc limit 1) as outcome
            from public.business_report_events e
            join public.redemptions r on r.id = e.redemption_id
            join public.offer_versions v on v.id = r.offer_version_id
            join public.organizations g on g.id = r.partner_organization_id
            where r.pet_id = p_pet_id and not r.is_demo and e.kind = 'disputed'
            order by e.redemption_id, e.seq desc) d), '[]'),
    -- about: pet, card (a claim made with it) or guardian (another case of a
    -- current Guardian, which may not concern this pet).
    'cases', coalesce((
      select jsonb_agg(jsonb_build_object('ticket_id', q.id, 'reference', q.reference_code, 'subject', q.subject,
                         'category', q.category, 'severity', q.severity, 'status', q.status, 'about', q.about,
                         'reporter_name', nullif(btrim(p.full_name), ''), 'created_at', q.created_at)
                       order by (q.about = 'guardian'), q.created_at desc, q.id)
      from (select t.*, case when t.related_pet_id = p_pet_id then 'pet' else 'card' end as about
            from private.ap_pet_cases(p_pet_id) t
            union all
            select t.*, 'guardian' from public.support_tickets t
            where t.reporter_id in (select g.guardian_id from public.guardianships g where g.pet_id = p_pet_id and g.status = 'active')
              and t.id not in (select x.id from private.ap_pet_cases(p_pet_id) x)) q
      left join public.profiles p on p.id = q.reporter_id), '[]'),
    'pledges', coalesce((
      select jsonb_agg(jsonb_build_object('pledge_id', i.id, 'business_name', g.public_name, 'offer_title', v.title,
                         'recipient_name', n.public_name, 'amount_minor', i.amount_minor, 'currency_code', i.currency_code,
                         'status', i.status, 'reversed', exists (
                           select 1 from public.economic_events x where x.event_type = 'reversal' and x.status = 'finalized'
                             and x.source_type = 'donation_intent' and x.source_id = i.id),
                         'created_at', i.created_at) order by i.created_at desc, i.id)
      from public.donation_intents i
      join public.redemptions r on r.id = i.redemption_id
      join public.offer_versions v on v.id = r.offer_version_id
      left join public.organizations g on g.id = i.partner_organization_id
      left join public.donation_recipients n on n.id = i.recipient_id
      where r.pet_id = p_pet_id and not i.is_demo), '[]'));
end $$;
revoke all on function public.platform_pet_record(uuid) from public, anon, authenticated;
grant execute on function public.platform_pet_record(uuid) to authenticated;
comment on function public.platform_pet_record(uuid) is
  '#607: one pet''s Guardians, shelters, proof, cards, moves, disputes, support cases and recorded pledges, for an administrator.';

-------------------------------------------------------------------------------
-- 3. Transactions of one pet
-------------------------------------------------------------------------------
-- As in 20270101200000, with p_pet_id.
drop function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer);
create function public.platform_transactions(p_organization_id uuid default null, p_offer_id uuid default null,
                                             p_member_id uuid default null, p_state text default null,
                                             p_from date default null, p_to date default null,
                                             p_limit integer default 50, p_offset integer default 0,
                                             p_pet_id uuid default null)
returns table(claim_id uuid, redemption_id uuid, offer_id uuid, offer_title text, organization_id uuid, business_name text,
              member_id uuid, member_name text, pet_id uuid, pet_name text, tier_applied text,
              state text, claimed_at timestamptz, expires_at timestamptz,
              redeemed_at timestamptz, redeemed_by_name text, redemption_method text,
              retail_amount_minor bigint, paid_amount_minor bigint, currency_code text,
              reversed_at timestamptz, reversal_reason text, can_reverse boolean, total_count bigint,
              shelter_organization_id uuid, shelter_name text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  if p_state is not null and p_state not in ('claimed', 'redeemed', 'reversed', 'disputed', 'expired', 'cancelled') then
    raise exception 'Unknown transaction state' using errcode = '22023';
  end if;
  return query
  with listed as (
    select c.id, c.offer_id, c.guardian_id, c.shelter_organization_id, c.pet_id, c.claimed_at, least(c.expires_at, v.ends_at) as closes_at,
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
      and (p_pet_id is null or c.pet_id = p_pet_id)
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
         ev.created_at, ev.reason, coalesce(l.redemption_status = 'confirmed', false), l.total,
         l.shelter_organization_id, h.public_name
  from page l
  left join public.profiles m on m.id = l.guardian_id
  left join public.organizations h on h.id = l.shelter_organization_id
  left join public.pets t on t.id = l.pet_id
  left join public.profiles s on s.id = l.confirmed_by
  left join public.offer_claim_evidence_snapshots e on e.claim_id = l.id
  left join lateral (
    select x.created_at, x.reason from public.redemption_events x
    where x.redemption_id = l.redemption_id and x.event_type = 'reversed' order by x.id desc limit 1) ev on true
  order by l.claimed_at desc, l.id;
end $$;
revoke all on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer, uuid) to authenticated;
comment on function public.platform_transactions(uuid, uuid, uuid, text, date, date, integer, integer, uuid) is
  '#607: every claim and its redemption for an administrator, newest first, at most 100 a page. Never returns a code.';

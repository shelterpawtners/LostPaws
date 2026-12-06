-- IF-05 (#253, #311): certified eligibility at claim time (D-045).
-- Founder approval for `integration`: #325 comment 7455497681. Production,
-- `main` and live database writes stay founder-gated.
--
-- * E1: only the canonical record (`pet_adoption_records`, `verified`) certifies.
--   The legacy `pets.shelter_confirmed_at` is never read for eligibility.
-- * E2: a shelter confirmation certifies at once only when the shelter's
--   email is an approved shelter contact (exact address or approved domain).
--   Otherwise it waits in `shelter_confirmation_reviews` for an administrator.
-- * E3: no expiry. E6 (founder: leave them valid): revocation affects new
--   claims only; open claims are not touched.
-- * E4/E5: any active Guardian of the pet; a certified claim names the pet;
--   the best tier applies automatically.
-- * E7: for one year after a reported death, Guardians named in the
--   compassionate transition keep the certified tier on People-side offers,
--   if the adoption was verified before the death was reported.
-- * E8: per-pet limits count across Guardians (unchanged); at most 4 active
--   co-Guardians per pet; certified tier paused 30 days after a transfer to a
--   new primary.
-- * E9: businesses see the tier, the benefit and "Certified Shelter Pet: yes"
--   only (validate_redemption_code). Evidence stays private.
-- * Claim and preview share one tier decision (private.if05_choose_tier).
--   The claim can refuse a tier or version that differs from the preview the
--   Guardian accepted (hint `preview_changed`).
-- Lock order: offer, version, pet, then claim rows (as R3); administrator
-- reviews lock the pet first, as DB-1 B.

-------------------------------------------------------------------------------
-- 1. Approved shelter contacts and shelter confirmation reviews (E2)
-------------------------------------------------------------------------------
create table public.approved_shelter_contacts (
  id uuid primary key default gen_random_uuid(),
  match_kind text not null check (match_kind in ('email', 'domain')),
  match_value text not null check (match_value = lower(btrim(match_value)) and char_length(match_value) between 3 and 254),
  shelter_name text not null check (btrim(shelter_name) <> '' and char_length(shelter_name) <= 200),
  shelter_organization_id uuid references public.organizations(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  note text check (note is null or char_length(note) <= 1000),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz not null default clock_timestamp(),
  revoked_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 1000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((status = 'revoked') = (revoked_at is not null)),
  check (match_kind <> 'email' or match_value ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  check (match_kind <> 'domain' or match_value ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$')
);
create unique index approved_shelter_contacts_one_active on public.approved_shelter_contacts(match_kind, match_value)
  where status = 'active';
create trigger approved_shelter_contacts_touch before update on public.approved_shelter_contacts
  for each row execute function private.touch();
comment on table public.approved_shelter_contacts is
  'IF-05 E2: shelter email addresses or domains an administrator trusts. A shelter confirmation sent to one certifies at once; any other confirmation waits for administrator review. Administrators only.';

create table public.shelter_confirmation_reviews (
  id uuid primary key default gen_random_uuid(),
  adoption_verification_request_id uuid not null unique
    references public.adoption_verification_requests(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  shelter_name text not null,
  shelter_email text,
  response_adoption_date date,
  responded_at timestamptz,
  review_status text not null default 'pending' check (review_status in ('pending', 'verified', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  approved_contact_id uuid references public.approved_shelter_contacts(id) on delete set null,
  adoption_record_id uuid references public.pet_adoption_records(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((review_status = 'pending') = (reviewed_at is null)),
  check (review_status <> 'verified' or adoption_record_id is not null)
);
create index shelter_confirmation_reviews_queue on public.shelter_confirmation_reviews(created_at)
  where review_status = 'pending';
create index shelter_confirmation_reviews_pet on public.shelter_confirmation_reviews(pet_id);
create trigger shelter_confirmation_reviews_touch before update on public.shelter_confirmation_reviews
  for each row execute function private.touch();
comment on table public.shelter_confirmation_reviews is
  'IF-05 E2: shelter confirmations from contacts that are not approved. They certify only after an administrator verifies them. Administrators only.';

alter table public.approved_shelter_contacts enable row level security;
alter table public.shelter_confirmation_reviews enable row level security;
revoke all on table public.approved_shelter_contacts from anon, authenticated;
revoke all on table public.shelter_confirmation_reviews from anon, authenticated;
grant select on table public.approved_shelter_contacts to authenticated, service_role;
grant select on table public.shelter_confirmation_reviews to authenticated, service_role;
create policy approved_shelter_contacts_admin_read on public.approved_shelter_contacts for select to authenticated
  using (private.is_platform_admin());
create policy shelter_confirmation_reviews_admin_read on public.shelter_confirmation_reviews for select to authenticated
  using (private.is_platform_admin());

-- The active approved contact for an email: exact address first, then domain.
create function private.if05_approved_contact(p_email text) returns uuid
language sql stable set search_path = '' as $$
  select c.id from public.approved_shelter_contacts c
  where c.status = 'active' and p_email is not null and position('@' in p_email) > 0
    and ((c.match_kind = 'email' and c.match_value = lower(btrim(p_email)))
      or (c.match_kind = 'domain' and c.match_value = split_part(lower(btrim(p_email)), '@', 2)))
  order by (c.match_kind = 'email') desc, c.approved_at
  limit 1
$$;
revoke all on function private.if05_approved_contact(text) from public, anon, authenticated;

-- Approve (or reuse) a contact. Public mailbox domains are never approved as a whole.
create function private.if05_approve_contact(
  p_match_kind text, p_match_value text, p_shelter_name text, p_shelter_organization_id uuid,
  p_note text, p_actor uuid
) returns table(contact_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_value text := lower(btrim(p_match_value));
  v_id uuid;
begin
  if p_match_kind is null or p_match_kind not in ('email', 'domain') then
    raise exception 'Contact scope must be email or domain' using errcode = '22023';
  end if;
  if coalesce(v_value, '') = ''
     or (p_match_kind = 'email' and v_value !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
     or (p_match_kind = 'domain' and v_value !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$') then
    raise exception 'Enter a valid email address or domain' using errcode = '22023';
  end if;
  if p_match_kind = 'domain' and v_value in ('gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com',
       'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com') then
    raise exception 'A public email domain cannot be approved; approve the exact address instead' using errcode = '23514';
  end if;
  if coalesce(btrim(p_shelter_name), '') = '' then
    raise exception 'Shelter or rescue name is required' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('if05_contact:' || p_match_kind || ':' || v_value, 0));
  select c.id into v_id from public.approved_shelter_contacts c
  where c.match_kind = p_match_kind and c.match_value = v_value and c.status = 'active';
  if v_id is not null then
    return query select v_id, false;
    return;
  end if;
  insert into public.approved_shelter_contacts(match_kind, match_value, shelter_name, shelter_organization_id, note, approved_by)
  values (p_match_kind, v_value, left(btrim(p_shelter_name), 200), p_shelter_organization_id,
          left(nullif(btrim(p_note), ''), 1000), p_actor)
  returning id into v_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor, 'shelter_contact.approve', 'approved_shelter_contact', v_id, 'success',
          jsonb_build_object('match_kind', p_match_kind, 'shelter_organization_id', p_shelter_organization_id));
  return query select v_id, true;
end $$;
revoke all on function private.if05_approve_contact(text, text, text, uuid, text, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Shelter path: approved contacts certify; others wait for review
-------------------------------------------------------------------------------
create or replace function private.db1b_on_adoption_request_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_contact public.approved_shelter_contacts;
  v_record uuid;
  v_review uuid;
  v_is_demo boolean;
begin
  -- Same lock order as the administrator path: the pet first.
  select p.is_demo into v_is_demo from public.pets p where p.id = new.pet_id for update;
  if exists (select 1 from public.pet_adoption_record_sources s where s.adoption_verification_request_id = new.id)
     or exists (select 1 from public.shelter_confirmation_reviews r where r.adoption_verification_request_id = new.id) then
    return null;
  end if;
  select c.* into v_contact from public.approved_shelter_contacts c
  where c.id = private.if05_approved_contact(new.shelter_email);
  if v_contact.id is null then
    insert into public.shelter_confirmation_reviews(adoption_verification_request_id, pet_id, shelter_name, shelter_email,
                                                    response_adoption_date, responded_at, is_demo)
    values (new.id, new.pet_id, new.shelter_name, lower(btrim(new.shelter_email)), new.response_adoption_date,
            new.responded_at, coalesce(v_is_demo, false))
    returning id into v_review;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (null, 'shelter_confirmation.queued', 'shelter_confirmation_review', v_review, 'success',
            jsonb_build_object('pet_id', new.pet_id, 'request_id', new.id));
    return null;
  end if;
  v_record := private.db1b_record_adoption(new.pet_id, 'shelter_confirmation', 'shelter_verified', new.id, null,
                                           new.response_adoption_date, new.shelter_name, null,
                                           coalesce(new.responded_at, clock_timestamp()));
  if v_contact.shelter_organization_id is not null then
    update public.pet_adoption_records r
    set shelter_organization_id = coalesce(r.shelter_organization_id, v_contact.shelter_organization_id)
    where r.id = v_record;
  end if;
  return null;
end $$;
revoke all on function private.db1b_on_adoption_request_confirmed() from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Administrator commands (E2)
-------------------------------------------------------------------------------
create function public.review_shelter_confirmation(
  p_review_id uuid,
  p_decision text,
  p_note text default null,
  p_approve_contact text default null,
  p_shelter_organization_id uuid default null
) returns table(review_status text, adoption_record_id uuid, approved_contact_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_pet_id uuid;
  v_rev public.shelter_confirmation_reviews;
  v_req public.adoption_verification_requests;
  v_record uuid;
  v_contact uuid;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('verify', 'reject') then
    raise exception 'Decision must be verify or reject' using errcode = '22023';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required to reject a confirmation' using errcode = '22023';
  end if;
  if p_approve_contact is not null and (p_decision <> 'verify' or p_approve_contact not in ('email', 'domain')) then
    raise exception 'A contact can be approved only when verifying, as email or domain' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  select r.pet_id into v_pet_id from public.shelter_confirmation_reviews r where r.id = p_review_id;
  if v_pet_id is null then
    raise exception 'Shelter confirmation not found' using errcode = '42501';
  end if;

  perform 1 from public.pets p where p.id = v_pet_id for update;
  select * into v_rev from public.shelter_confirmation_reviews r where r.id = p_review_id for update;
  if v_rev.review_status <> 'pending' then
    if (p_decision = 'verify' and v_rev.review_status = 'verified')
       or (p_decision = 'reject' and v_rev.review_status = 'rejected') then
      return query select v_rev.review_status, v_rev.adoption_record_id, v_rev.approved_contact_id, false;
      return;
    end if;
    raise exception 'This confirmation has already been reviewed' using errcode = '23514';
  end if;

  if p_decision = 'reject' then
    update public.shelter_confirmation_reviews r
    set review_status = 'rejected', reviewed_by = v_user, reviewed_at = clock_timestamp(), review_note = left(btrim(p_note), 1000)
    where r.id = v_rev.id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_user, 'shelter_confirmation.reject', 'shelter_confirmation_review', v_rev.id, 'success',
            jsonb_build_object('pet_id', v_pet_id));
    return query select 'rejected'::text, null::uuid, null::uuid, true;
    return;
  end if;

  select * into v_req from public.adoption_verification_requests q where q.id = v_rev.adoption_verification_request_id;
  if p_approve_contact is not null then
    if coalesce(v_rev.shelter_email, '') = '' then
      raise exception 'This confirmation has no shelter email to approve' using errcode = '23514';
    end if;
    select a.contact_id into v_contact
    from private.if05_approve_contact(p_approve_contact,
           case when p_approve_contact = 'email' then v_rev.shelter_email else split_part(v_rev.shelter_email, '@', 2) end,
           v_rev.shelter_name, p_shelter_organization_id, p_note, v_user) a;
  end if;
  v_record := private.db1b_record_adoption(v_pet_id, 'shelter_confirmation', 'shelter_verified', v_req.id, null,
                                           v_rev.response_adoption_date, v_rev.shelter_name, v_user,
                                           clock_timestamp());
  if p_shelter_organization_id is not null then
    update public.pet_adoption_records r
    set shelter_organization_id = coalesce(r.shelter_organization_id, p_shelter_organization_id)
    where r.id = v_record;
  end if;
  update public.shelter_confirmation_reviews r
  set review_status = 'verified', reviewed_by = v_user, reviewed_at = clock_timestamp(),
      review_note = left(nullif(btrim(p_note), ''), 1000), approved_contact_id = v_contact, adoption_record_id = v_record
  where r.id = v_rev.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_user, 'shelter_confirmation.verify', 'shelter_confirmation_review', v_rev.id, 'success',
          jsonb_strip_nulls(jsonb_build_object('pet_id', v_pet_id, 'adoption_record_id', v_record,
            'approved_contact_id', v_contact)));
  return query select 'verified'::text, v_record, v_contact, true;
end $$;

create function public.approve_shelter_contact(
  p_match_kind text,
  p_match_value text,
  p_shelter_name text,
  p_shelter_organization_id uuid default null,
  p_note text default null
) returns table(contact_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  return query select a.contact_id, a.changed
    from private.if05_approve_contact(p_match_kind, p_match_value, p_shelter_name, p_shelter_organization_id, p_note, v_user) a;
end $$;

-- Revoking a contact affects only confirmations that arrive later.
create function public.revoke_shelter_contact(p_contact_id uuid, p_reason text)
returns table(status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_contact public.approved_shelter_contacts;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  select * into v_contact from public.approved_shelter_contacts c where c.id = p_contact_id for update;
  if v_contact.id is null then
    raise exception 'Shelter contact not found' using errcode = '42501';
  end if;
  if v_contact.status = 'revoked' then
    return query select 'revoked'::text, false;
    return;
  end if;
  update public.approved_shelter_contacts c
  set status = 'revoked', revoked_at = clock_timestamp(), revoked_by = v_user, revoke_reason = left(btrim(p_reason), 1000)
  where c.id = v_contact.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_user, 'shelter_contact.revoke', 'approved_shelter_contact', v_contact.id, 'success', '{}'::jsonb);
  return query select 'revoked'::text, true;
end $$;

-------------------------------------------------------------------------------
-- 4. At most four active co-Guardians per pet (E8)
-------------------------------------------------------------------------------
-- Writers already hold the pet row lock (DB-1 B lock order), so the count is stable.
create function private.if05_co_guardian_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.relationship = 'co_guardian' and new.status = 'active' and new.ended_at is null
     and (tg_op = 'INSERT' or old.relationship is distinct from 'co_guardian'
          or old.status is distinct from 'active' or old.ended_at is not null)
     and (select count(*) from public.guardianships g
          where g.pet_id = new.pet_id and g.relationship = 'co_guardian' and g.status = 'active'
            and g.ended_at is null and g.id <> new.id) >= 4 then
    raise exception 'A pet can have at most four co-Guardians' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.if05_co_guardian_cap() from public, anon, authenticated;
create trigger guardianships_if05_co_guardian_cap before insert or update on public.guardianships
  for each row execute function private.if05_co_guardian_cap();

-------------------------------------------------------------------------------
-- 5. Certification basis (E1, E4, E7, E8)
-------------------------------------------------------------------------------
-- basis: adoption_record | compassionate_transition | none.
-- reason: certified | compassionate_transition | not_guardian | demo_mismatch |
--   pet_inactive | not_verified | verification_pending | verification_revoked |
--   pets_side_after_death | transition_not_available | transfer_pause.
create function private.if05_certification(p_pet_id uuid, p_guardian_id uuid, p_market_side text, p_offer_demo boolean)
returns table(basis text, reason text, adoption_record_id uuid, transition_id uuid,
              certified_hold_until timestamptz, transition_through date)
language plpgsql stable set search_path = '' as $$
declare
  v_pet public.pets;
  v_rec public.pet_adoption_records;
  v_tr public.pet_compassionate_transitions;
  v_primary public.guardianships;
begin
  select p.* into v_pet from public.pets p where p.id = p_pet_id;
  if v_pet.id is null or not private.is_active_guardian(p_pet_id, p_guardian_id, array['primary', 'co_guardian']) then
    return query select 'none'::text, 'not_guardian'::text, null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;
  if v_pet.is_demo is distinct from coalesce(p_offer_demo, false) then
    return query select 'none'::text, 'demo_mismatch'::text, null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;
  if v_pet.record_status <> 'active' then
    return query select 'none'::text, 'pet_inactive'::text, null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;

  select r.* into v_rec from public.pet_adoption_records r
  where r.pet_id = p_pet_id and r.record_status = 'verified' and r.is_demo = v_pet.is_demo;
  if v_rec.id is null then
    return query select 'none'::text,
      case
        when exists (select 1 from public.adoption_evidence_reviews e where e.pet_id = p_pet_id and e.review_status = 'pending')
          or exists (select 1 from public.shelter_confirmation_reviews s where s.pet_id = p_pet_id and s.review_status = 'pending')
          then 'verification_pending'
        when exists (select 1 from public.pet_adoption_records r where r.pet_id = p_pet_id and r.record_status = 'revoked')
          then 'verification_revoked'
        else 'not_verified'
      end, null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;

  if v_pet.life_status = 'deceased' then
    if p_market_side is distinct from 'people' then
      return query select 'none'::text, 'pets_side_after_death'::text, null::uuid, null::uuid, null::timestamptz, null::date;
      return;
    end if;
    select t.* into v_tr from public.pet_compassionate_transitions t
    join public.pet_death_records d on d.id = t.death_record_id
    where t.pet_id = p_pet_id and t.guardian_id = p_guardian_id and t.status = 'recorded'
      and d.review_status in ('pending', 'verified')
      and t.starts_on <= current_date and current_date < t.ends_on
      and v_rec.verified_at <= d.reported_at
    order by t.created_at desc
    limit 1;
    if v_tr.id is null then
      return query select 'none'::text, 'transition_not_available'::text, null::uuid, null::uuid, null::timestamptz, null::date;
      return;
    end if;
    return query select 'compassionate_transition'::text, 'compassionate_transition'::text, v_rec.id, v_tr.id,
      null::timestamptz, (v_tr.ends_on - 1);
    return;
  end if;

  -- A transfer to a new primary pauses the certified tier for 30 days.
  select g.* into v_primary from public.guardianships g
  where g.pet_id = p_pet_id and g.relationship = 'primary' and g.ended_at is null;
  if v_primary.id is not null and v_primary.started_at > now() - interval '30 days'
     and exists (select 1 from public.guardianships g
                 where g.pet_id = p_pet_id and g.relationship = 'primary' and g.ended_at is not null
                   and g.id <> v_primary.id) then
    return query select 'none'::text, 'transfer_pause'::text, null::uuid, null::uuid,
      v_primary.started_at + interval '30 days', null::date;
    return;
  end if;

  return query select 'adoption_record'::text, 'certified'::text, v_rec.id, null::uuid, null::timestamptz, null::date;
end $$;
revoke all on function private.if05_certification(uuid, uuid, text, boolean) from public, anon, authenticated;

-- The tier a claim applies. tier is null when the claim is refused
-- (reason pet_required, or the certification reason for a certified-only offer).
create function private.if05_choose_tier(p_offer public.offers, p_version_id uuid, p_pet_id uuid, p_guardian_id uuid)
returns table(tier text, reason text, basis text, adoption_record_id uuid, transition_id uuid,
              certified_hold_until timestamptz, transition_through date)
language plpgsql stable set search_path = '' as $$
declare
  v_has_standard boolean;
  v_has_certified boolean;
  v_cert record;
begin
  select bool_or(b.tier = 'standard'), bool_or(b.tier = 'certified') into v_has_standard, v_has_certified
  from public.offer_version_benefits b where b.offer_version_id = p_version_id;
  v_has_standard := coalesce(v_has_standard, false);
  v_has_certified := coalesce(v_has_certified, false);

  if p_pet_id is null then
    if v_has_standard then
      return query select 'standard'::text, case when v_has_certified then 'no_pet' else 'standard' end,
        'standard'::text, null::uuid, null::uuid, null::timestamptz, null::date;
    else
      return query select null::text, 'pet_required'::text, 'none'::text, null::uuid, null::uuid, null::timestamptz, null::date;
    end if;
    return;
  end if;

  if not v_has_certified then
    return query select case when v_has_standard then 'standard' end, 'standard'::text, 'standard'::text,
      null::uuid, null::uuid, null::timestamptz, null::date;
    return;
  end if;
  select c.* into v_cert
  from private.if05_certification(p_pet_id, p_guardian_id, p_offer.market_side, private.m1_offer_demo_state(p_offer.id)) c;
  if v_cert.basis <> 'none' then
    return query select 'certified'::text, v_cert.reason, v_cert.basis, v_cert.adoption_record_id, v_cert.transition_id,
      v_cert.certified_hold_until, v_cert.transition_through;
  elsif v_has_standard then
    return query select 'standard'::text, v_cert.reason, 'standard'::text, null::uuid, null::uuid,
      v_cert.certified_hold_until, v_cert.transition_through;
  else
    return query select null::text, v_cert.reason, 'none'::text, null::uuid, null::uuid,
      v_cert.certified_hold_until, v_cert.transition_through;
  end if;
end $$;
revoke all on function private.if05_choose_tier(public.offers, uuid, uuid, uuid) from public, anon, authenticated;

-- The checks that make an offer claimable (same as R3 and public_structured_offers).
create function private.if05_offer_open(p_offer public.offers, p_version public.offer_versions) returns boolean
language sql stable set search_path = '' as $$
  select p_offer.id is not null and p_version.id is not null and p_offer.market_side is not null
    and p_offer.status = 'active'
    and p_version.status in ('published', 'scheduled') and p_version.published_at is not null
    and (p_version.starts_at is null or p_version.starts_at <= now())
    and (p_version.ends_at is null or p_version.ends_at > now())
    and exists (select 1 from public.organizations g where g.id = p_offer.organization_id and g.status = 'active')
    and private.organization_market_side_is_active(p_offer.organization_id, p_offer.market_side)
    and coalesce((select s.scope_kind <> 'group' or private.m1_group_scope_state(p_version.id) = 'connected'
                  from public.offer_version_scopes s where s.offer_version_id = p_version.id), false)
$$;
revoke all on function private.if05_offer_open(public.offers, public.offer_versions) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 6. Claim-time evidence: why the tier applied
-------------------------------------------------------------------------------
alter table public.offer_claim_evidence_snapshots
  add column eligibility_basis text not null default 'standard'
    check (eligibility_basis in ('standard', 'adoption_record', 'compassionate_transition')),
  add column adoption_record_id uuid references public.pet_adoption_records(id) on update restrict on delete restrict,
  add column transition_id uuid references public.pet_compassionate_transitions(id) on update restrict on delete restrict,
  add constraint offer_claim_evidence_snapshots_basis_shape check (
    (tier_applied = 'standard' and eligibility_basis = 'standard' and adoption_record_id is null and transition_id is null)
    or (tier_applied = 'certified' and eligibility_basis = 'adoption_record'
        and adoption_record_id is not null and transition_id is null)
    or (tier_applied = 'certified' and eligibility_basis = 'compassionate_transition'
        and adoption_record_id is not null and transition_id is not null));
comment on column public.offer_claim_evidence_snapshots.eligibility_basis is
  'IF-05: why the tier applied: standard, adoption_record (verified canonical record) or compassionate_transition (E7). Set only by claim_structured_offer.';

-- Every writer: a certified basis must match the claim's pet and Guardian at insert time.
create function private.if05_guard_claim_evidence_basis() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_claim public.offer_claims;
begin
  if new.eligibility_basis = 'standard' then
    return new;
  end if;
  select c.* into v_claim from public.offer_claims c where c.id = new.claim_id;
  if v_claim.pet_id is null
     or not exists (select 1 from public.pet_adoption_records r
                    where r.id = new.adoption_record_id and r.pet_id = v_claim.pet_id
                      and r.record_status = 'verified' and r.is_demo = v_claim.is_demo) then
    raise exception 'Certified claim evidence needs the pet''s verified adoption record' using errcode = '23514';
  end if;
  if new.eligibility_basis = 'compassionate_transition'
     and (new.market_side <> 'people'
          or not exists (select 1 from public.pet_compassionate_transitions t
                         where t.id = new.transition_id and t.pet_id = v_claim.pet_id
                           and t.guardian_id = v_claim.guardian_id and t.status = 'recorded'
                           and t.starts_on <= current_date and current_date < t.ends_on)) then
    raise exception 'Transition claim evidence needs the Guardian''s current transition on a People offer' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.if05_guard_claim_evidence_basis() from public, anon, authenticated;
create trigger offer_claim_evidence_snapshots_if05_basis before insert on public.offer_claim_evidence_snapshots
  for each row execute function private.if05_guard_claim_evidence_basis();

-------------------------------------------------------------------------------
-- 7. Claim and preview
-------------------------------------------------------------------------------
drop function public.claim_structured_offer(uuid, uuid, uuid);

create function public.claim_structured_offer(
  p_offer_id uuid,
  p_pet_id uuid default null,
  p_item_id uuid default null,
  p_expected_offer_version_id uuid default null,
  p_expected_tier text default null
) returns table(claim_id uuid, redeem_code text, expires_at timestamptz, tier_applied text, benefit jsonb)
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
  v_raw text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_expires timestamptz;
  v_used integer;
  v_demo boolean;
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
    -- Lock order: offer, version, pet. Revocation and guardianship changes wait.
    perform 1 from public.pets p where p.id = p_pet_id for share;
  end if;

  select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, p_pet_id, v_uid) c;
  if v_choice.tier is null then
    if v_choice.reason = 'pet_required' then
      raise exception 'Choose your adopted pet to claim this offer' using errcode = '23514', hint = 'pet_required';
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

  -- Limits. Per-pet limits count the pet's claims across all its Guardians (E8).
  select count(*) into v_used from public.offer_claims c
  where c.offer_version_id = v_version.id and c.status in ('claimed', 'reserved', 'utilized');
  if v_version.availability_limit is not null and v_used >= v_version.availability_limit then
    raise exception 'Offer inventory is no longer available' using errcode = '23514';
  end if;
  if v_version.per_user_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.guardian_id = v_uid and c.status <> 'cancelled') >= v_version.per_user_limit then
    raise exception 'Per-user claim limit reached' using errcode = '23514';
  end if;
  if p_pet_id is not null and v_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.pet_id = p_pet_id and c.status <> 'cancelled') >= v_version.per_pet_limit then
    raise exception 'Per-pet claim limit reached' using errcode = '23514';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  v_demo := private.m1_offer_demo_state(v_offer.id);
  insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
  values (v_token, 'guardian_redemption', encode(extensions.digest(v_raw, 'sha256'), 'hex'), 'offer_claim', v_claim, v_expires, v_uid);
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_uid, p_pet_id, 'claimed', v_expires, v_token, v_demo);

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
  return query select v_claim, v_raw, v_expires, v_choice.tier, private.db1a_benefit_json(v_version.id, v_choice.tier);
end $$;
revoke all on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.claim_structured_offer(uuid, uuid, uuid, uuid, text) to authenticated;

-- One row for "no pet" and one per pet the caller is an active Guardian of.
create function public.preview_offer_claim(p_offer_id uuid)
returns table(pet_id uuid, offer_version_id uuid, tier text, benefit jsonb, claimable boolean, reason text,
              limit_reached text, certified_hold_until timestamptz, transition_through date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_offer_limit text;
  v_pet uuid;
  v_choice record;
  v_limit text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id;
  if not coalesce(private.if05_offer_open(v_offer, v_version), false) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  if v_version.availability_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.status in ('claimed', 'reserved', 'utilized')) >= v_version.availability_limit then
    v_offer_limit := 'availability';
  elsif v_version.per_user_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.guardian_id = v_uid and c.status <> 'cancelled') >= v_version.per_user_limit then
    v_offer_limit := 'per_guardian';
  end if;

  for v_pet in
    select null::uuid
    union all
    (select g.pet_id from public.guardianships g join public.pets p on p.id = g.pet_id
     where g.guardian_id = v_uid and g.status = 'active' and g.ended_at is null
       and g.relationship in ('primary', 'co_guardian')
     order by p.name, g.pet_id)
  loop
    select c.* into v_choice from private.if05_choose_tier(v_offer, v_version.id, v_pet, v_uid) c;
    v_limit := v_offer_limit;
    if v_limit is null and v_pet is not null and v_version.per_pet_limit is not null and (
         select count(*) from public.offer_claims c
         where c.offer_version_id = v_version.id and c.pet_id = v_pet and c.status <> 'cancelled') >= v_version.per_pet_limit then
      v_limit := 'per_pet';
    end if;
    return query select v_pet, v_version.id, v_choice.tier,
      case when v_choice.tier is not null then private.db1a_benefit_json(v_version.id, v_choice.tier) end,
      v_choice.tier is not null and v_limit is null, v_choice.reason, v_limit,
      v_choice.certified_hold_until, v_choice.transition_through;
  end loop;
end $$;
revoke all on function public.preview_offer_claim(uuid) from public, anon;
grant execute on function public.preview_offer_claim(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 8. Business view at redemption (E9): the recorded tier and benefit only
-------------------------------------------------------------------------------
drop function public.validate_redemption_code(text);
create function public.validate_redemption_code(p_code text)
returns table(claim_id uuid, offer_title text, business_name text, expires_at timestamptz, status text,
              tier_applied text, certified_shelter_pet boolean, benefit jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
  select c.id, v.title, g.public_name, c.expires_at, c.status,
         e.tier_applied, coalesce(e.tier_applied = 'certified', false),
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end
  from private.secure_tokens t
  join public.offer_claims c on c.id = t.target_id
  join public.offers o on o.id = c.offer_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.organizations g on g.id = o.organization_id
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  where t.token_digest = encode(extensions.digest(p_code, 'sha256'), 'hex') and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null and (t.expires_at is null or t.expires_at > now())
    and c.status in ('claimed', 'reserved')
    and private.can_manage_org(o.organization_id, array['owner', 'administrator', 'publisher', 'member']);
end $$;
revoke all on function public.validate_redemption_code(text) from public, anon;
grant execute on function public.validate_redemption_code(text) to authenticated;

-------------------------------------------------------------------------------
-- 9. Grants and comments
-------------------------------------------------------------------------------
revoke all on function public.review_shelter_confirmation(uuid, text, text, text, uuid) from public, anon;
revoke all on function public.approve_shelter_contact(text, text, text, uuid, text) from public, anon;
revoke all on function public.revoke_shelter_contact(uuid, text) from public, anon;
grant execute on function public.review_shelter_confirmation(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.approve_shelter_contact(text, text, text, uuid, text) to authenticated;
grant execute on function public.revoke_shelter_contact(uuid, text) to authenticated;

comment on table public.pet_adoption_records is
  'Canonical adoption record: at most one verified record per pet. Fed by shelter confirmation (approved contacts, or administrator review of others) and by administrator-reviewed evidence; each contribution is a row in pet_adoption_record_sources. The only source of certified eligibility (IF-05).';

-- #607 L4: returns, rehoming, fosters and later Guardians.
--
-- One pet, one identity and one ShelterCARD through every home. This extends
-- the custody (private.shelter_pets), guardianship and adoption records:
--   * Return: a Guardian or the shelter starts it; the shelter confirms it has
--     the pet. A new custody row begins and every Guardian's access ends.
--   * Rehome: the Guardian names the next person and the original shelter
--     confirms. The next adoption then runs through the same paperwork,
--     invitation and acceptance as any other adoption.
--   * Private rehome: a primary transfer without the shelter pauses Certified
--     status until an administrator reviews it. OWNER DECISION OPEN: whether
--     such a pet keeps Certified status.
--   * Foster: dated temporary care on a custody row. No account, no
--     guardianship, no Certified benefit.
-- Every move locks the pet row first (no key update: a code being redeemed at
-- the counter can still finish, so the two never wait on each other). Guardians' open codes for the pet end in
-- the same transaction. Sends no email. Reasons and labels are not legal text.

-------------------------------------------------------------------------------
-- 1. Tables and statuses
-------------------------------------------------------------------------------
alter table public.guardianships drop constraint guardianships_end_reason_check;
alter table public.guardianships add constraint guardianships_end_reason_check
  check (end_reason is null or end_reason in ('legacy', 'server', 'left', 'removed_by_primary', 'transferred', 'promoted',
                                              'administrator', 'returned', 'rehomed'));

-- under_review: rehomed without the shelter. ended: the pet went back to the
-- shelter, or the review ended it. Neither counts as verified anywhere.
alter table public.pet_adoption_records drop constraint pet_adoption_records_record_status_check;
alter table public.pet_adoption_records add constraint pet_adoption_records_record_status_check
  check (record_status in ('verified', 'revoked', 'under_review', 'ended'));

create table private.pet_moves (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  move_kind text not null check (move_kind in ('return', 'rehome', 'private_rehome')),
  move_status text not null check (move_status in ('requested', 'confirmed', 'declined', 'cancelled', 'in_review', 'kept', 'ended')),
  started_side text not null check (started_side in ('guardian', 'shelter')),
  started_by uuid references public.profiles(id) on delete set null,
  shelter_organization_id uuid references public.organizations(id) on delete restrict,
  adoption_record_id uuid references public.pet_adoption_records(id) on delete set null,
  from_guardianship_id uuid references public.guardianships(id) on delete set null,
  to_guardianship_id uuid references public.guardianships(id) on delete set null,
  shelter_pet_id uuid references private.shelter_pets(id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 1000),
  -- Kept only while the request is open.
  new_guardian_name text check (new_guardian_name is null or char_length(new_guardian_name) <= 200),
  new_guardian_email text check (new_guardian_email is null or char_length(new_guardian_email) <= 254),
  requested_at timestamptz not null default clock_timestamp(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 1000),
  is_demo boolean not null default false,
  check ((move_status in ('requested', 'in_review')) = (decided_at is null)),
  check (move_status = 'requested' or (new_guardian_name is null and new_guardian_email is null)),
  check (move_kind = 'private_rehome' or shelter_organization_id is not null)
);
create unique index pet_moves_one_open on private.pet_moves(pet_id) where move_status = 'requested';
create unique index pet_moves_one_review on private.pet_moves(pet_id) where move_status = 'in_review';
create index pet_moves_pet on private.pet_moves(pet_id, requested_at desc);
create index pet_moves_shelter on private.pet_moves(shelter_organization_id, requested_at desc);
create index pet_moves_started_by on private.pet_moves(started_by);
create index pet_moves_decided_by on private.pet_moves(decided_by);
create index pet_moves_record on private.pet_moves(adoption_record_id);
create index pet_moves_from on private.pet_moves(from_guardianship_id);
create index pet_moves_to on private.pet_moves(to_guardianship_id);
create index pet_moves_custody on private.pet_moves(shelter_pet_id);
comment on table private.pet_moves is
  '#607 L4: a pet going back to its shelter or to another Guardian. RPCs only. Never shown to a later Guardian.';

create table private.pet_move_events (
  id uuid primary key default gen_random_uuid(),
  move_id uuid not null references private.pet_moves(id) on delete cascade,
  move_status text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  note text,
  occurred_at timestamptz not null default clock_timestamp()
);
create index pet_move_events_move on private.pet_move_events(move_id, occurred_at);
create index pet_move_events_actor on private.pet_move_events(actor_id);
comment on table private.pet_move_events is '#607 L4: append-only. Every status a move has had.';

create table private.pet_foster_placements (
  id uuid primary key default gen_random_uuid(),
  shelter_pet_id uuid not null references private.shelter_pets(id) on delete cascade,
  foster_name text not null check (btrim(foster_name) <> '' and char_length(foster_name) <= 200),
  starts_on date not null,
  ends_on date not null,
  ended_on date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  ended_by uuid references public.profiles(id) on delete set null,
  check (ends_on >= starts_on),
  check (ended_on is null or ended_on >= starts_on)
);
create unique index pet_foster_placements_one_open on private.pet_foster_placements(shelter_pet_id) where ended_on is null;
create index pet_foster_placements_pet on private.pet_foster_placements(shelter_pet_id);
create index pet_foster_placements_created_by on private.pet_foster_placements(created_by);
create index pet_foster_placements_ended_by on private.pet_foster_placements(ended_by);
comment on table private.pet_foster_placements is
  '#607 L4: temporary care of a pet still in the shelter''s custody. A foster has no guardianship and no Certified benefit. The name is for that shelter''s staff only.';

-- Home details an earlier Guardian typed. Kept as history, read by nobody
-- through the app, and cleared from the live profile when the home changes.
create table private.pet_home_details_history (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  kept_at timestamptz not null default clock_timestamp()
);
create index pet_home_details_history_pet on private.pet_home_details_history(pet_id);

create trigger pet_home_details_history_no_update before update on private.pet_home_details_history
  for each row execute function private.block_all_mutation();

alter table private.pet_moves enable row level security;
alter table private.pet_move_events enable row level security;
alter table private.pet_foster_placements enable row level security;
alter table private.pet_home_details_history enable row level security;
revoke all on table private.pet_moves, private.pet_move_events, private.pet_foster_placements, private.pet_home_details_history
  from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. History is added to, never rewritten
-------------------------------------------------------------------------------
create function private.l4_log_move() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.move_status = old.move_status then
    return null;
  end if;
  insert into private.pet_move_events(move_id, move_status, actor_id, note)
  values (new.id, new.move_status, (select auth.uid()), coalesce(new.decision_note, new.reason));
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values ((select auth.uid()), 'pet_move.' || new.move_status, 'pet', new.pet_id, 'success',
          jsonb_build_object('move_id', new.id, 'move_kind', new.move_kind));
  return null;
end $$;
create trigger pet_moves_log after insert or update on private.pet_moves
  for each row execute function private.l4_log_move();

create function private.l4_freeze_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'pet_move_events' then
    -- Only a deleted account may clear its own name.
    if new.actor_id is null and to_jsonb(new) - 'actor_id' = to_jsonb(old) - 'actor_id' then
      return new;
    end if;
  elsif tg_table_name = 'pet_moves' then
    if old.move_status in ('requested', 'in_review')
       or (new.move_status = old.move_status and new.pet_id = old.pet_id and new.move_kind = old.move_kind
           and new.decided_at = old.decided_at and new.decision_note is not distinct from old.decision_note
           and new.reason is not distinct from old.reason) then
      return new;
    end if;
  elsif new.custody_status = old.custody_status and new.pet_id = old.pet_id
        and new.shelter_organization_id = old.shelter_organization_id
        and new.custody_started_at = old.custody_started_at then
    return new;
  end if;
  raise exception 'Record is append-only' using errcode = '23514', hint = 'history';
end $$;
-- Rows go only with their pet (a cascade runs inside another trigger).
create function private.l4_no_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_catalog.pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'Record is append-only' using errcode = '23514', hint = 'history';
end $$;
create trigger pet_move_events_no_delete before delete on private.pet_move_events
  for each row execute function private.l4_no_delete();
create trigger pet_moves_no_delete before delete on private.pet_moves
  for each row execute function private.l4_no_delete();
create trigger pet_foster_placements_no_delete before delete on private.pet_foster_placements
  for each row execute function private.l4_no_delete();
create trigger pet_home_details_history_no_delete before delete on private.pet_home_details_history
  for each row execute function private.l4_no_delete();

create trigger pet_move_events_freeze before update on private.pet_move_events
  for each row execute function private.l4_freeze_history();
create trigger pet_moves_freeze before update on private.pet_moves
  for each row execute function private.l4_freeze_history();
create trigger shelter_pets_l4_freeze before update on private.shelter_pets
  for each row when (old.custody_status <> 'in_care') execute function private.l4_freeze_history();

-------------------------------------------------------------------------------
-- 3. Helpers
-------------------------------------------------------------------------------
-- Ends Guardians' open codes for a pet: one Guardian's, or (null) everyone's.
-- Same lock order as the counter (token, then claim), so a code being used at
-- this moment is either finished first or refused.
create function private.l4_close_guardian_codes(p_pet_id uuid, p_guardian_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_closed uuid[];
begin
  select array_agg(c.id) into v_ids from public.offer_claims c
  where c.guardian_id is not null and (p_guardian_id is null or c.guardian_id = p_guardian_id)
    and c.status in ('claimed', 'reserved')
    and (c.pet_id = p_pet_id
         or (c.pet_id is null and exists (
               select 1 from public.offer_claim_evidence_snapshots s
               join public.pet_adoption_records r on r.id = s.adoption_record_id
               where s.claim_id = c.id and r.pet_id = p_pet_id)));
  if v_ids is null then
    return 0;
  end if;
  perform 1 from private.secure_tokens t
  where t.target_type = 'offer_claim' and t.target_id = any(v_ids) and t.purpose = 'guardian_redemption'
  order by t.id for update;
  with closed as (
    update public.offer_claims c set status = 'cancelled', cancelled_at = clock_timestamp()
    where c.id = any(v_ids) and c.status in ('claimed', 'reserved') returning c.id)
  select array_agg(id) into v_closed from closed;
  if v_closed is null then
    return 0;
  end if;
  update private.secure_tokens t set revoked_at = clock_timestamp()
  where t.target_type = 'offer_claim' and t.target_id = any(v_closed) and t.purpose = 'guardian_redemption'
    and t.revoked_at is null and t.used_at is null;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values ((select auth.uid()), 'pet_move.offer_codes_closed', 'pet', p_pet_id, 'success',
          jsonb_build_object('count', cardinality(v_closed)));
  return cardinality(v_closed);
end $$;

-- An earlier home's area and private notes do not travel with the pet.
create function private.l4_clear_home_details(p_pet_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.pet_home_details_history(pet_id, details)
  select d.pet_id, jsonb_strip_nulls(jsonb_build_object('sitter_notes', d.sitter_notes, 'city', d.city,
           'state_province', d.state_province, 'postal_code', d.postal_code, 'updated_by', d.updated_by))
  from public.pet_profile_details d
  where d.pet_id = p_pet_id and num_nonnulls(d.sitter_notes, d.city, d.state_province, d.postal_code) > 0;
  update public.pet_profile_details d
  set sitter_notes = null, city = null, state_province = null, postal_code = null, updated_by = null,
      revision = d.revision + 1, updated_at = clock_timestamp()
  where d.pet_id = p_pet_id;
end $$;

-- When the pet last went back through its shelter. Earlier records stay in the
-- history and out of a later Guardian's reach.
create function private.l4_visible_from(p_pet_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select coalesce(max(m.decided_at), '-infinity'::timestamptz) from private.pet_moves m
  where m.pet_id = p_pet_id and m.move_status = 'confirmed'
$$;

-- The shelter of the pet's latest verified adoption.
create function private.l4_adoption(p_pet_id uuid) returns public.pet_adoption_records
language sql stable security definer set search_path = '' as $$
  select r from public.pet_adoption_records r
  where r.pet_id = p_pet_id
    -- An ended record still says which shelter the pet can go back to. A revoked one does not.
    and (r.record_status in ('verified', 'under_review')
         or (r.record_status = 'ended' and r.shelter_organization_id is not null))
  order by array_position(array['verified', 'under_review', 'ended'], r.record_status::text), r.verified_at desc limit 1
$$;

-- Paperwork and shelter replies still waiting for review belong to the Guardian who
-- sent them, so they close when the pet moves on.
create function private.l4_close_open_proof(p_pet_id uuid, p_by uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.adoption_evidence_reviews e
  set review_status = 'rejected', reviewed_at = clock_timestamp(), reviewed_by = p_by, review_note = p_note
  where e.pet_id = p_pet_id and e.review_status = 'pending';
  update public.shelter_confirmation_reviews c
  set review_status = 'rejected', reviewed_at = clock_timestamp(), reviewed_by = p_by, review_note = p_note
  where c.pet_id = p_pet_id and c.review_status = 'pending';
end $$;

create function private.l4_reason(p_reason text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_reason is null then
    raise exception 'A reason is required' using errcode = '22023', hint = 'reason_needed';
  elsif char_length(v_reason) > 1000 then
    raise exception 'The reason is too long' using errcode = '22023', hint = 'reason_too_long';
  end if;
  return v_reason;
end $$;

-------------------------------------------------------------------------------
-- 4. What follows every change of Guardian, whichever function made it
-------------------------------------------------------------------------------
-- A Guardian's access ended: so do their open codes for this pet.
create function private.l4_guardianship_ended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Promoted: the same person goes on as primary. Server: maintenance, no move.
  if new.end_reason not in ('promoted', 'server', 'legacy') then
    perform private.l4_close_guardian_codes(new.pet_id, new.guardian_id);
    -- Any link this person made to the pet's record stops working too.
    update private.secure_tokens t set revoked_at = clock_timestamp()
    where t.purpose = 'pet_passport' and t.target_id = new.pet_id and t.created_by = new.guardian_id
      and t.revoked_at is null and t.used_at is null;
  end if;
  return null;
end $$;
create trigger guardianships_l4_ended after update of ended_at on public.guardianships
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function private.l4_guardianship_ended();

-- A primary transfer without the shelter: Certified status waits for review.
create function private.l4_private_rehome() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rec public.pet_adoption_records;
  v_from uuid;
begin
  perform 1 from public.pets p where p.id = new.pet_id for no key update;
  update private.pet_moves m
  set move_status = 'cancelled', decided_at = clock_timestamp(), decided_by = new.guardian_id,
      decision_note = 'guardian_changed', new_guardian_name = null, new_guardian_email = null
  where m.pet_id = new.pet_id and m.move_status = 'requested';
  perform private.l4_clear_home_details(new.pet_id);
  perform private.l4_close_open_proof(new.pet_id, null, 'guardian_changed');
  select r.* into v_rec from public.pet_adoption_records r
  where r.pet_id = new.pet_id and r.record_status in ('verified', 'under_review')
  order by (r.record_status = 'verified') desc, r.verified_at desc limit 1 for update;
  if v_rec.id is null then
    return null;
  end if;
  -- Handed on again before the review: that review closes and a new one names the new Guardian.
  update private.pet_moves m
  set move_status = 'ended', decided_at = clock_timestamp(), decision_note = 'guardian_changed'
  where m.pet_id = new.pet_id and m.move_status = 'in_review';
  -- Owner decision 2026-12-31: a pet rehomed without the shelter keeps its Certified status.
  -- The move is logged. The existing 30-day pause after a transfer still applies, so open codes close.
  perform private.l4_close_guardian_codes(new.pet_id, null);
  select i.inviter_guardianship_id into v_from from public.guardianship_invitations i where i.id = new.invitation_id;
  insert into private.pet_moves(pet_id, move_kind, move_status, started_side, started_by, shelter_organization_id,
                                adoption_record_id, from_guardianship_id, to_guardianship_id, is_demo,
                                decided_at, decision_note)
  values (new.pet_id, 'private_rehome', 'kept', 'guardian',
          (select g.guardian_id from public.guardianships g where g.id = v_from),
          v_rec.shelter_organization_id, v_rec.id, v_from, new.id, v_rec.is_demo, clock_timestamp(), 'status_kept');
  return null;
end $$;
create trigger guardianships_l4_private_rehome after insert on public.guardianships
  for each row when (new.relationship = 'primary' and new.start_reason = 'transfer' and new.ended_at is null)
  execute function private.l4_private_rehome();

-- A person who no longer has the pet cannot get a code for it, even if they
-- asked at the moment the pet moved. Waits for a move in progress.
create function private.l4_claim_needs_guardian() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.pets p where p.id = new.pet_id for share;
  if not private.is_active_guardian(new.pet_id, new.guardian_id, array['primary', 'co_guardian'])
     and exists (select 1 from public.guardianships g where g.pet_id = new.pet_id and g.guardian_id = new.guardian_id) then
    raise exception 'This pet is no longer in your care' using errcode = '42501', hint = 'not_current_guardian';
  end if;
  return new;
end $$;
create trigger offer_claims_l4_guardian before insert on public.offer_claims
  for each row when (new.pet_id is not null and new.guardian_id is not null)
  execute function private.l4_claim_needs_guardian();

-- Runs before the evidence check, so that check sees a finished move.
create function private.l4_evidence_waits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.pets p
  where p.id = (select r.pet_id from public.pet_adoption_records r where r.id = new.adoption_record_id) for share;
  return new;
end $$;
create trigger a_l4_evidence_waits before insert on public.offer_claim_evidence_snapshots
  for each row when (new.adoption_record_id is not null) execute function private.l4_evidence_waits();

-- One card for life: a new verified adoption takes over the card of the one
-- that ended. Sorted before the trigger that would otherwise issue a second.
create function private.l4_carry_card() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.pawsport_certificates c where c.adoption_record_id = new.id) then
    update public.pawsport_certificates c set adoption_record_id = new.id
    where c.id = (select k.id from public.pawsport_certificates k join public.pet_adoption_records r on r.id = k.adoption_record_id
                  where k.pet_id = new.pet_id and k.status = 'active' and r.record_status in ('ended', 'under_review')
                  order by k.issued_at desc, k.id limit 1);
  end if;
  return null;
end $$;
create trigger a_l4_carry_card after insert on public.pet_adoption_records
  for each row when (new.record_status = 'verified') execute function private.l4_carry_card();

-------------------------------------------------------------------------------
-- 5. Return and rehome
-------------------------------------------------------------------------------
create function private.l4_open_move(
  p_pet_id uuid, p_kind text, p_side text, p_reason text, p_name text, p_email text
) returns table(move_id uuid, move_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_pet public.pets;
  v_rec public.pet_adoption_records;
  v_open private.pet_moves;
  v_primary uuid;
  v_id uuid;
begin
  -- The caller holds the pet row lock.
  select p.* into v_pet from public.pets p where p.id = p_pet_id;
  if v_pet.record_status <> 'active' or v_pet.life_status <> 'living' then
    raise exception 'This pet record is not active' using errcode = '23514', hint = 'pet_not_active';
  end if;
  select g.id into v_primary from public.guardianships g
  where g.pet_id = p_pet_id and g.relationship = 'primary' and g.ended_at is null;
  if v_primary is null then
    raise exception 'This pet has no Guardian' using errcode = '23514', hint = 'not_current_guardian';
  end if;
  v_rec := private.l4_adoption(p_pet_id);
  if v_rec.shelter_organization_id is null then
    raise exception 'No shelter has confirmed this pet''s adoption' using errcode = '23514', hint = 'no_shelter';
  end if;
  select m.* into v_open from private.pet_moves m where m.pet_id = p_pet_id and m.move_status = 'requested' for update;
  if v_open.id is not null then
    if v_open.move_kind = p_kind and v_open.started_side = p_side
       and v_open.new_guardian_name is not distinct from p_name and v_open.new_guardian_email is not distinct from p_email then
      return query select v_open.id, v_open.move_status, false;
      return;
    end if;
    raise exception 'A move is already waiting for this pet' using errcode = '23514', hint = 'move_open';
  end if;
  insert into private.pet_moves(pet_id, move_kind, move_status, started_side, started_by, shelter_organization_id,
    adoption_record_id, from_guardianship_id, reason, new_guardian_name, new_guardian_email, is_demo)
  values (p_pet_id, p_kind, 'requested', p_side, (select auth.uid()), v_rec.shelter_organization_id, v_rec.id, v_primary,
    p_reason, p_name, p_email, v_pet.is_demo)
  returning id into v_id;
  return query select v_id, 'requested'::text, true;
end $$;

create function public.start_pet_move(p_pet_id uuid, p_move_kind text, p_reason text, p_new_guardian jsonb default null)
returns table(move_id uuid, move_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_reason text;
  v_name text;
  v_email text;
begin
  if v_user is null or not private.is_active_guardian(p_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  if p_move_kind is null or p_move_kind not in ('return', 'rehome') then
    raise exception 'The move must be return or rehome' using errcode = '22023', hint = 'move_kind';
  end if;
  v_reason := private.l4_reason(p_reason);
  if p_move_kind = 'rehome' then
    perform private.p1_only_keys(p_new_guardian, array['adopter_name', 'adopter_email']);
    v_name := nullif(btrim(p_new_guardian ->> 'adopter_name'), '');
    v_email := lower(nullif(btrim(p_new_guardian ->> 'adopter_email'), ''));
    if v_name is null or char_length(v_name) > 200 then
      raise exception 'The new Guardian''s name is required' using errcode = '22023', hint = 'new_guardian_name';
    end if;
    if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'A valid email for the new Guardian is required' using errcode = '22023', hint = 'new_guardian_email';
    end if;
  elsif p_new_guardian is not null then
    raise exception 'A return does not name a new Guardian' using errcode = '22023', hint = 'new_guardian';
  end if;
  perform 1 from public.pets p where p.id = p_pet_id for no key update;
  if not private.is_active_guardian(p_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  return query select * from private.l4_open_move(p_pet_id, p_move_kind, 'guardian', v_reason, v_name, v_email);
end $$;

-- The shelter starts a return from its own record of the adoption.
create function public.shelter_start_pet_return(p_shelter_pet_id uuid, p_reason text)
returns table(move_id uuid, move_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets;
  v_rec public.pet_adoption_records;
begin
  select s.* into v_sp from private.shelter_pets s where s.id = p_shelter_pet_id;
  perform private.s5_assert_staff(v_sp.shelter_organization_id);
  perform 1 from public.pets p where p.id = v_sp.pet_id for no key update;
  perform private.s5_assert_staff(v_sp.shelter_organization_id);
  v_rec := private.l4_adoption(v_sp.pet_id);
  if v_sp.custody_status <> 'adopted' or v_rec.shelter_organization_id is distinct from v_sp.shelter_organization_id
     or exists (select 1 from private.shelter_pets s where s.pet_id = v_sp.pet_id and s.custody_status = 'in_care') then
    raise exception 'This pet was not adopted from your shelter' using errcode = '23514', hint = 'no_shelter';
  end if;
  return query select * from private.l4_open_move(v_sp.pet_id, 'return', 'shelter', private.l4_reason(p_reason), null, null);
end $$;

-- The shelter confirms: it has the pet (return), or it agrees to the new
-- Guardian (rehome). Access, codes, card and custody change together.
create function public.confirm_pet_move(p_move_id uuid, p_guardian jsonb default null)
returns table(move_id uuid, move_status text, shelter_pet_id uuid, activation_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_move private.pet_moves;
  v_pet public.pets;
  v_last private.shelter_pets;
  v_org public.organizations;
  v_g public.guardianships;
  v_chip text;
  v_new uuid;
  v_activation uuid;
  v_end text;
begin
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  perform private.s5_assert_staff(v_move.shelter_organization_id);
  if v_move.move_kind = 'private_rehome' then
    raise exception 'An administrator reviews this move' using errcode = '42501';
  end if;
  -- Lock order: pet, move, guardianships, codes, card, custody.
  select p.* into v_pet from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  perform private.s5_assert_staff(v_move.shelter_organization_id);
  if v_move.move_status <> 'requested' then
    raise exception 'This move is no longer open' using errcode = '23514', hint = 'not_open';
  end if;
  if v_pet.life_status <> 'living' or v_pet.record_status = 'withdrawn' then
    raise exception 'This pet record is not active' using errcode = '23514', hint = 'pet_not_active';
  end if;
  if v_move.move_kind = 'return' and p_guardian is not null then
    raise exception 'A return does not name a new Guardian' using errcode = '22023', hint = 'new_guardian';
  elsif v_move.move_kind = 'rehome' then
    perform private.p1_only_keys(p_guardian, array['adoption_date', 'consent_basis']);
  end if;
  if not exists (select 1 from public.guardianships g
                 where g.id = v_move.from_guardianship_id and g.ended_at is null) then
    raise exception 'The pet has a different Guardian now' using errcode = '23514', hint = 'not_open';
  end if;
  v_end := case when v_move.move_kind = 'return' then 'returned' else 'rehomed' end;

  -- Every Guardian's access ends; the trigger ends their open codes.
  for v_g in select g.* from public.guardianships g where g.pet_id = v_pet.id and g.ended_at is null order by g.id for update loop
    update public.guardianships g
    set status = 'ended', ended_at = clock_timestamp(), end_reason = v_end, ended_by = v_user where g.id = v_g.id;
    perform private.db1b_supersede_invitations(v_g.id, 'pet_' || v_end);
    perform private.db1b_log_pet_event(v_pet.id, 'guardianship_ended', v_user, 'shelter', v_g.id, v_move.id,
                                       v_g.relationship, 'ended', v_end);
  end loop;
  perform private.l4_close_guardian_codes(v_pet.id, null);
  perform private.l4_close_open_proof(v_pet.id, v_user, 'pet_' || v_end);
  update private.pet_moves m
  set move_status = 'ended', decided_at = clock_timestamp(), decided_by = v_user, decision_note = 'pet_' || v_end
  where m.pet_id = v_pet.id and m.move_status = 'in_review';
  update public.pet_adoption_records r set record_status = 'ended'
  where r.pet_id = v_pet.id and r.record_status in ('verified', 'under_review');
  perform private.l4_clear_home_details(v_pet.id);
  update public.pets p
  set guardianship_revision = p.guardianship_revision + 1, record_status = 'active',
      record_status_changed_at = case when p.record_status <> 'active' then clock_timestamp() else p.record_status_changed_at end,
      status_revision = p.status_revision + (p.record_status <> 'active')::integer
  where p.id = v_pet.id;

  -- A new custody period for the same pet, with the shelter's own facts.
  select s.* into v_last from private.shelter_pets s
  where s.pet_id = v_pet.id and s.shelter_organization_id = v_move.shelter_organization_id
  order by s.custody_started_at desc, s.id limit 1;
  select private.cl07_normalize_chip(i.identifier_value) into v_chip from public.pet_identifiers i
  where i.pet_id = v_pet.id and i.identifier_type = 'microchip'
    and private.cl07_normalize_chip(i.identifier_value) ~ '^[0-9A-Z]{9,15}$'
  order by i.created_at limit 1;
  select o.* into v_org from public.organizations o where o.id = v_move.shelter_organization_id;
  insert into private.shelter_pets(shelter_organization_id, pet_id, created_by, pet_name, species, breed, sex,
    approximate_birth_date, microchip_number, source_animal_id, report_card, is_demo)
  values (v_move.shelter_organization_id, v_pet.id, v_user, left(coalesce(nullif(btrim(v_pet.name), ''), 'Unnamed pet'), 100),
    left(coalesce(nullif(btrim(v_pet.species), ''), v_last.species, 'Unknown'), 50), left(v_pet.breed, 100),
    case when v_pet.sex in ('female', 'male', 'unknown') then v_pet.sex end, v_pet.approximate_birth_date,
    coalesce(v_chip, v_last.microchip_number), v_last.source_animal_id, coalesce(v_last.report_card, '{}'::jsonb), v_pet.is_demo)
  returning id into v_new;

  -- The same card now stands on the shelter's custody, until the next
  -- verified adoption takes it over. A revoked card stays revoked.
  update public.pawsport_certificates c
  set adoption_record_id = null, shelter_pet_id = v_new, shelter_organization_id = v_org.id,
      shelter_name = left(coalesce(nullif(btrim(v_org.public_name), ''), c.shelter_name), 200)
  where c.id = (select k.id from public.pawsport_certificates k where k.pet_id = v_pet.id
                order by (k.status = 'active') desc, (k.adoption_record_id = v_move.adoption_record_id) desc nulls last,
                         k.issued_at desc, k.id limit 1);

  update private.pet_moves m
  set move_status = 'confirmed', decided_at = clock_timestamp(), decided_by = v_user, shelter_pet_id = v_new,
      new_guardian_name = null, new_guardian_email = null
  where m.id = v_move.id;
  perform private.s1_audit(v_user, 'returned', v_new, jsonb_build_object('pet_id', v_pet.id, 'move_id', v_move.id, 'move_kind', v_move.move_kind));

  if v_move.move_kind = 'rehome' then
    -- Not an adoption yet: paperwork, invitation and acceptance follow.
    select n.activation_id into v_activation from public.name_shelter_pet_guardian(v_new,
      p_guardian || jsonb_build_object('adopter_name', v_move.new_guardian_name, 'adopter_email', v_move.new_guardian_email)) n;
  end if;
  return query select v_move.id, 'confirmed'::text, v_new, v_activation;
end $$;

-- Stop an open move: the Guardian cancels, the shelter declines.
create function public.close_pet_move(p_move_id uuid, p_reason text)
returns table(move_id uuid, move_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_move private.pet_moves;
  v_status text;
  v_reason text;
begin
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  if v_user is null or v_move.id is null or v_move.move_kind = 'private_rehome' then
    raise exception 'Not authorized for this move' using errcode = '42501';
  end if;
  perform 1 from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  if private.is_active_guardian(v_move.pet_id, v_user, array['primary'])
     and exists (select 1 from public.guardianships g where g.id = v_move.from_guardianship_id and g.guardian_id = v_user) then
    v_status := 'cancelled';
  elsif coalesce(private.cl07_is_shelter_member(v_move.shelter_organization_id, v_user), false) then
    v_status := 'declined';
  else
    raise exception 'Not authorized for this move' using errcode = '42501';
  end if;
  v_reason := private.l4_reason(p_reason);
  if v_move.move_status <> 'requested' then
    raise exception 'This move is no longer open' using errcode = '23514', hint = 'not_open';
  end if;
  update private.pet_moves m
  set move_status = v_status, decided_at = clock_timestamp(), decided_by = v_user, decision_note = v_reason,
      new_guardian_name = null, new_guardian_email = null
  where m.id = v_move.id;
  return query select v_move.id, v_status;
end $$;

-- OWNER DECISION OPEN: until it is made, an administrator decides each case.
create function public.review_private_rehome(p_move_id uuid, p_decision text, p_note text)
returns table(move_id uuid, move_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_move private.pet_moves;
  v_note text;
begin
  if auth.uid() is null or not coalesce(private.is_platform_admin(), false) then
    raise exception 'Platform administrator access is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('keep', 'end') then
    raise exception 'The decision must be keep or end' using errcode = '22023', hint = 'decision';
  end if;
  v_note := private.l4_reason(p_note);
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  perform 1 from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  if v_move.id is null or v_move.move_status <> 'in_review' then
    raise exception 'This move is not waiting for review' using errcode = '23514', hint = 'not_open';
  end if;
  if p_decision = 'keep' and exists (select 1 from public.pet_adoption_records r
                                     where r.pet_id = v_move.pet_id and r.record_status = 'verified') then
    raise exception 'The pet already has a newer verified adoption' using errcode = '23514', hint = 'newer_adoption';
  end if;
  update public.pet_adoption_records r
  set record_status = case when p_decision = 'keep' then 'verified' else 'ended' end
  where r.id = v_move.adoption_record_id and r.record_status = 'under_review';
  if not found then
    raise exception 'The adoption is no longer under review' using errcode = '23514', hint = 'not_open';
  end if;
  update private.pet_moves m
  set move_status = case when p_decision = 'keep' then 'kept' else 'ended' end, decided_at = clock_timestamp(),
      decided_by = auth.uid(), decision_note = v_note
  where m.id = v_move.id;
  return query select v_move.id, case when p_decision = 'keep' then 'kept' else 'ended' end;
end $$;

-------------------------------------------------------------------------------
-- 6. Fosters
-------------------------------------------------------------------------------
create function public.start_pet_foster(p_shelter_pet_id uuid, p_foster_name text, p_starts_on date, p_ends_on date)
returns table(foster_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_name text := nullif(btrim(p_foster_name), '');
  v_open private.pet_foster_placements;
  v_id uuid;
begin
  if v_name is null or char_length(v_name) > 200 then
    raise exception 'The foster''s name is required' using errcode = '22023', hint = 'foster_name';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'Foster care needs a start date and an end date after it' using errcode = '22023', hint = 'foster_dates';
  end if;
  select f.* into v_open from private.pet_foster_placements f where f.shelter_pet_id = v_sp.id and f.ended_on is null;
  if v_open.id is not null then
    if v_open.foster_name = v_name and v_open.starts_on = p_starts_on and v_open.ends_on = p_ends_on then
      return query select v_open.id, false;
      return;
    end if;
    raise exception 'This pet is already in foster care' using errcode = '23514', hint = 'foster_open';
  end if;
  insert into private.pet_foster_placements(shelter_pet_id, foster_name, starts_on, ends_on, created_by)
  values (v_sp.id, v_name, p_starts_on, p_ends_on, auth.uid()) returning id into v_id;
  perform private.s1_audit(auth.uid(), 'foster_started', v_sp.id, jsonb_build_object('foster_id', v_id));
  return query select v_id, true;
end $$;

create function public.end_pet_foster(p_foster_id uuid, p_ended_on date default current_date)
returns table(foster_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_f private.pet_foster_placements;
  v_sp private.shelter_pets;
begin
  select f.* into v_f from private.pet_foster_placements f where f.id = p_foster_id;
  select s.* into v_sp from private.shelter_pets s where s.id = v_f.shelter_pet_id for update;
  perform private.s5_assert_staff(v_sp.shelter_organization_id);
  select f.* into v_f from private.pet_foster_placements f where f.id = p_foster_id for update;
  if v_f.ended_on is not null then
    return query select v_f.id, false;
    return;
  end if;
  if p_ended_on is null or p_ended_on < v_f.starts_on or p_ended_on > current_date then
    raise exception 'The end date must be between the start date and today' using errcode = '22023', hint = 'foster_dates';
  end if;
  update private.pet_foster_placements f set ended_on = p_ended_on, ended_by = auth.uid() where f.id = v_f.id;
  perform private.s1_audit(auth.uid(), 'foster_ended', v_sp.id, jsonb_build_object('foster_id', v_f.id));
  return query select v_f.id, true;
end $$;

-- Foster care ends when the shelter's custody does.
create function private.l4_custody_ends_foster() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.pet_foster_placements f set ended_on = greatest(f.starts_on, current_date), ended_by = (select auth.uid())
  where f.shelter_pet_id = new.id and f.ended_on is null;
  return null;
end $$;
create trigger shelter_pets_l4_foster after update of custody_status on private.shelter_pets
  for each row when (old.custody_status = 'in_care' and new.custody_status <> 'in_care')
  execute function private.l4_custody_ends_foster();

-- As 20261206120000, except that the 30-day pause after a transfer does not
-- apply to a new Guardian who adopted through a shelter.
create or replace function private.if05_certification(p_pet_id uuid, p_guardian_id uuid, p_market_side text, p_offer_demo boolean)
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

  -- A transfer to a new primary pauses the certified tier for 30 days. A new
  -- adoption through a shelter is not a transfer: it has its own proof (L4).
  select g.* into v_primary from public.guardianships g
  where g.pet_id = p_pet_id and g.relationship = 'primary' and g.ended_at is null;
  if v_primary.id is not null and v_primary.start_reason <> 'shelter_activation' and v_primary.started_at > now() - interval '30 days'
     and exists (select 1 from public.guardianships g
                 where g.pet_id = p_pet_id and g.relationship = 'primary' and g.ended_at is not null
                   and g.id <> v_primary.id) then
    return query select 'none'::text, 'transfer_pause'::text, null::uuid, null::uuid,
      v_primary.started_at + interval '30 days', null::date;
    return;
  end if;

  return query select 'adoption_record'::text, 'certified'::text, v_rec.id, null::uuid, null::timestamptz, null::date;
end $$;

-------------------------------------------------------------------------------
-- 7. Reading
-------------------------------------------------------------------------------
create function public.list_pet_moves(p_shelter_organization_id uuid default null)
returns table(move_id uuid, pet_id uuid, pet_name text, move_kind text, move_status text, started_side text,
              shelter_organization_id uuid, shelter_name text, reason text, new_guardian_name text, new_guardian_email text,
              requested_at timestamptz, decided_at timestamptz, shelter_pet_id uuid, can_confirm boolean,
              can_close boolean, can_review boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := coalesce(private.is_platform_admin(), false);
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is not null and not v_admin then
    perform private.s5_assert_staff(p_shelter_organization_id);
  end if;
  return query
  select m.id, m.pet_id, p.name, m.move_kind, m.move_status, m.started_side, m.shelter_organization_id, o.public_name,
    case when v_staff.yes or v_from.yes or v_admin then m.reason end,
    case when v_staff.yes or v_from.yes or v_admin then m.new_guardian_name end,
    case when v_staff.yes or v_from.yes or v_admin then m.new_guardian_email end,
    m.requested_at, m.decided_at, case when v_staff.yes or v_admin then m.shelter_pet_id end,
    v_staff.yes and m.move_status = 'requested',
    (v_staff.yes or v_from.yes) and m.move_status = 'requested',
    v_admin and m.move_status = 'in_review'
  from private.pet_moves m
  join public.pets p on p.id = m.pet_id
  left join public.organizations o on o.id = m.shelter_organization_id
  cross join lateral (select p_shelter_organization_id is not null
                        and coalesce(private.cl07_is_shelter_member(m.shelter_organization_id, v_user), false) as yes) v_staff
  cross join lateral (select exists (select 1 from public.guardianships g
                        where g.id = m.from_guardianship_id and g.guardian_id = v_user) as yes) v_from
  where case
    when p_shelter_organization_id is not null then m.shelter_organization_id = p_shelter_organization_id
    else v_admin or v_from.yes or exists (select 1 from public.guardianships g
                                          where g.id = m.to_guardianship_id and g.guardian_id = v_user) end
  order by (m.decided_at is null) desc, m.requested_at desc
  limit 200;
end $$;

-- Every home, in order. Names no person: a later Guardian and the shelter see
-- that there was a Guardian or a foster, never who.
create function public.pet_custody_history(p_pet_id uuid)
returns table(step_no integer, holder_kind text, holder_label text, started_at timestamptz, ended_at timestamptz,
              end_reason text, is_current boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not (coalesce(private.is_platform_admin(), false)
      or private.is_active_guardian(p_pet_id, v_user, array['primary', 'co_guardian'])
      or exists (select 1 from private.shelter_pets s where s.pet_id = p_pet_id and s.custody_status = 'in_care'
                   and private.cl07_is_shelter_member(s.shelter_organization_id, v_user))) then
    raise exception 'Not authorized for this pet' using errcode = '42501';
  end if;
  return query
  with steps as (
    select 'shelter'::text as kind, o.public_name as label, s.custody_started_at as began, s.custody_ended_at as finished,
           case when s.custody_status <> 'in_care' then s.custody_status end as why, s.id, 0 as rank
    from private.shelter_pets s join public.organizations o on o.id = s.shelter_organization_id where s.pet_id = p_pet_id
    union all
    select 'foster', 'Foster care', greatest(f.starts_on::timestamptz, s.custody_started_at), f.ended_on::timestamptz,
           case when f.ended_on is not null then 'foster_ended' end, f.id, 1
    from private.pet_foster_placements f join private.shelter_pets s on s.id = f.shelter_pet_id where s.pet_id = p_pet_id
    union all
    select 'guardian', 'Guardian ' || row_number() over (order by g.started_at, g.id), g.started_at, g.ended_at, g.end_reason, g.id, 2
    from public.guardianships g where g.pet_id = p_pet_id and g.relationship = 'primary')
  select (row_number() over (order by t.began, t.rank, t.id))::integer, t.kind, t.label, t.began, t.finished, t.why, t.finished is null
  from steps t order by t.began, t.rank, t.id;
end $$;

-- Existing read rules let a pet's current primary Guardian read what an earlier
-- one filed. Evidence belongs to the person who sent it.
drop policy adoption_evidence_reviews_read on public.adoption_evidence_reviews;
create policy adoption_evidence_reviews_read on public.adoption_evidence_reviews for select to authenticated
  using (submitted_by = (select auth.uid()) or private.is_platform_admin());

drop policy pet_guardian_events_read on public.pet_guardian_events;
create policy pet_guardian_events_read on public.pet_guardian_events for select to authenticated
  using ((private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
          and occurred_at > private.l4_visible_from(pet_id))
         or private.is_platform_admin());

drop policy guardian_read on public.guardianships;
create policy guardian_read on public.guardianships for select to authenticated
  using (guardian_id = (select auth.uid())
         or (private.is_active_guardian(pet_id, (select auth.uid()), array['primary'])
             and started_at > private.l4_visible_from(pet_id)));

drop policy guardianship_invitations_read on public.guardianship_invitations;
create policy guardianship_invitations_read on public.guardianship_invitations for select to authenticated
  using ((private.is_active_guardian(pet_id, (select auth.uid()), array['primary'])
          and created_at > private.l4_visible_from(pet_id))
         or responded_by = (select auth.uid())
         or private.is_platform_admin());

-- As in 20270101600000, except for a reply that arrives after the pet has moved on.
create or replace function private.adoption_keep_reply(
  p_request_id uuid, p_adoption_date date, p_shelter_organization_id uuid, p_recorded_by uuid, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.adoption_verification_requests;
  v_demo boolean;
  v_record uuid;
begin
  select q.* into v_req from public.adoption_verification_requests q where q.id = p_request_id;
  select p.is_demo into v_demo from public.pets p where p.id = v_req.pet_id;
  insert into public.adoption_shelter_confirmations(pet_id, guardian_id, confirmation_source, adoption_verification_request_id,
    shelter_name, shelter_organization_id, confirmed_by, confirmed_at, reported_adoption_date, note, recorded_by, is_demo)
  values (v_req.pet_id, v_req.requested_by, 'shelter_reply', v_req.id, left(btrim(v_req.shelter_name), 200),
    p_shelter_organization_id, left(nullif(btrim(v_req.responder_name), ''), 200),
    coalesce(v_req.responded_at, clock_timestamp()), p_adoption_date, left(nullif(btrim(p_note), ''), 1000), p_recorded_by,
    coalesce(v_demo, false))
  on conflict (adoption_verification_request_id) do nothing;

  select r.id into v_record from public.pet_adoption_records r
  where r.pet_id = v_req.pet_id and r.record_status = 'verified';
  -- A reply about an earlier Guardian is kept, but says nothing about the current adoption.
  if v_record is not null and not exists (
       select 1 from public.guardianships g
       where g.pet_id = v_req.pet_id and g.guardian_id = v_req.requested_by and g.ended_at is null) then
    return null;
  end if;
  if v_record is not null then
    v_record := private.db1b_record_adoption(v_req.pet_id, 'shelter_confirmation', 'shelter_verified', v_req.id, null,
                  p_adoption_date, v_req.shelter_name, p_recorded_by,
                  case when p_recorded_by is null then coalesce(v_req.responded_at, clock_timestamp()) else clock_timestamp() end);
    if p_shelter_organization_id is not null then
      update public.pet_adoption_records r
      set shelter_organization_id = coalesce(r.shelter_organization_id, p_shelter_organization_id)
      where r.id = v_record;
    end if;
  end if;
  return v_record;
end $$;

-------------------------------------------------------------------------------
-- 8. Grants
-------------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.l4_log_move()', 'private.l4_freeze_history()', 'private.l4_no_delete()', 'private.l4_close_guardian_codes(uuid, uuid)',
    'private.l4_clear_home_details(uuid)', 'private.l4_visible_from(uuid)', 'private.l4_adoption(uuid)', 'private.l4_close_open_proof(uuid, uuid, text)', 'private.l4_reason(text)',
    'private.l4_guardianship_ended()', 'private.l4_private_rehome()', 'private.l4_claim_needs_guardian()',
    'private.l4_evidence_waits()', 'private.l4_carry_card()', 'private.l4_custody_ends_foster()',
    'private.l4_open_move(uuid, text, text, text, text, text)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.start_pet_move(uuid, text, text, jsonb)', 'public.shelter_start_pet_return(uuid, text)',
    'public.confirm_pet_move(uuid, jsonb)', 'public.close_pet_move(uuid, text)',
    'public.review_private_rehome(uuid, text, text)', 'public.start_pet_foster(uuid, text, date, date)',
    'public.end_pet_foster(uuid, date)', 'public.list_pet_moves(uuid)', 'public.pet_custody_history(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- Read rules run as the caller; the private schema is not exposed as an API.
grant execute on function private.l4_visible_from(uuid) to authenticated;

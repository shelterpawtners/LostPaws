-- DB-1 slice B (#253), part 3 of 4: Guardian-reported death, administrator
-- review and the one-year compassionate transition as DATA ONLY.
--
-- D-042 (5): a Guardian-reported death, reviewable by an administrator,
-- starts the one-year compassionate transition. Three dates stay separate:
-- the actual date of death (death_date), when it was reported (reported_at)
-- and when an administrator verified it (verified_at).
--
-- The transition rows have NO eligibility, claim, reward or access effect.
-- Nothing in the database reads them for a decision; certified eligibility is
-- a later, separately approved milestone.

-------------------------------------------------------------------------------
-- 1. Death records
-------------------------------------------------------------------------------
create table public.pet_death_records (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  reported_by uuid references public.profiles(id) on delete set null,
  reporter_guardianship_id uuid references public.guardianships(id) on delete set null,
  death_date date not null,
  reported_at timestamptz not null default clock_timestamp(),
  review_status text not null default 'pending' check (review_status in ('pending', 'verified', 'rejected', 'withdrawn')),
  verified_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  guardian_note text check (guardian_note is null or char_length(guardian_note) <= 1000),
  withdrawn_at timestamptz,
  withdrawn_by uuid references public.profiles(id) on delete set null,
  provenance_code text not null default 'guardian_entered' references public.provenance_types(code),
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((review_status = 'verified') = (verified_at is not null)),
  check ((review_status = 'withdrawn') = (withdrawn_at is not null)),
  check (review_status not in ('verified', 'rejected') or reviewed_at is not null),
  check (death_date <= (reported_at at time zone 'UTC')::date + 1)
);
-- One open (pending or verified) death record per pet.
create unique index pet_death_records_one_open on public.pet_death_records(pet_id)
  where review_status in ('pending', 'verified');
create index pet_death_records_review_queue on public.pet_death_records(reported_at) where review_status = 'pending';

create trigger pet_death_records_touch before update on public.pet_death_records
  for each row execute function private.touch();

comment on table public.pet_death_records is
  'Guardian-reported deaths. death_date is the actual date of death; reported_at when the Guardian reported it; verified_at when an administrator verified it. Written only by report_pet_death, withdraw_pet_death_report and review_pet_death_report.';

-------------------------------------------------------------------------------
-- 2. Compassionate transition (data only)
-------------------------------------------------------------------------------
create table public.pet_compassionate_transitions (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  guardianship_id uuid not null references public.guardianships(id) on delete cascade,
  guardian_id uuid references public.profiles(id) on delete set null,
  death_record_id uuid not null references public.pet_death_records(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  start_basis text not null default 'death_date' check (start_basis in ('death_date')),
  status text not null default 'recorded' check (status in ('recorded', 'cancelled')),
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or cancel_reason in ('death_report_withdrawn', 'death_report_rejected')),
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (death_record_id, guardianship_id),
  check (ends_on = (starts_on + interval '1 year')::date),
  check ((status = 'cancelled') = (cancelled_at is not null) and (cancelled_at is null) = (cancel_reason is null))
);
create index pet_compassionate_transitions_guardian on public.pet_compassionate_transitions(guardian_id);
create index pet_compassionate_transitions_pet on public.pet_compassionate_transitions(pet_id);

create trigger pet_compassionate_transitions_touch before update on public.pet_compassionate_transitions
  for each row execute function private.touch();

comment on table public.pet_compassionate_transitions is
  'DATA ONLY. One row per guardianship that was active when a death was reported: the one-year period [starts_on, ends_on) from the actual date of death. It has no eligibility, claim, reward or access effect; nothing reads it for a decision until a separately approved eligibility milestone.';

-------------------------------------------------------------------------------
-- 3. RLS (read-only to clients)
-------------------------------------------------------------------------------
alter table public.pet_death_records enable row level security;
alter table public.pet_compassionate_transitions enable row level security;
revoke all on table public.pet_death_records from anon, authenticated;
revoke all on table public.pet_compassionate_transitions from anon, authenticated;
grant select on table public.pet_death_records to authenticated, service_role;
grant select on table public.pet_compassionate_transitions to authenticated, service_role;

create policy pet_death_records_read on public.pet_death_records for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or private.is_platform_admin());
create policy pet_compassionate_transitions_read on public.pet_compassionate_transitions for select to authenticated
  using (guardian_id = (select auth.uid()) or private.is_platform_admin());

-------------------------------------------------------------------------------
-- 4. Internal: set life status, cancel or move transitions
-------------------------------------------------------------------------------
create function private.db1b_set_life_status(p_pet_id uuid, p_status text, p_actor uuid, p_actor_role text,
                                             p_death_record_id uuid, p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_rev integer;
begin
  select p.life_status into v_old from public.pets p where p.id = p_pet_id;
  if v_old = p_status then
    select p.status_revision into v_rev from public.pets p where p.id = p_pet_id;
    return v_rev;
  end if;
  update public.pets p
  set life_status = p_status, life_status_changed_at = clock_timestamp(), status_revision = p.status_revision + 1
  where p.id = p_pet_id
  returning p.status_revision into v_rev;
  perform private.db1b_log_pet_event(p_pet_id, 'life_status_changed', p_actor, p_actor_role, null, p_death_record_id,
                                     v_old, p_status, p_reason);
  return v_rev;
end $$;
revoke all on function private.db1b_set_life_status(uuid, text, uuid, text, uuid, text) from public, anon, authenticated;

create function private.db1b_cancel_transitions(p_death_record_id uuid, p_reason text) returns void
language sql security definer set search_path = '' as $$
  update public.pet_compassionate_transitions
  set status = 'cancelled', cancelled_at = clock_timestamp(), cancel_reason = p_reason
  where death_record_id = p_death_record_id and status = 'recorded';
$$;
revoke all on function private.db1b_cancel_transitions(uuid, text) from public, anon, authenticated;

create function private.db1b_move_transitions(p_death_record_id uuid, p_death_date date) returns void
language sql security definer set search_path = '' as $$
  update public.pet_compassionate_transitions
  set starts_on = p_death_date, ends_on = (p_death_date + interval '1 year')::date
  where death_record_id = p_death_record_id and status = 'recorded';
$$;
revoke all on function private.db1b_move_transitions(uuid, date) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 5. Report a death (active primary Guardian)
-------------------------------------------------------------------------------
-- Repeating the same date returns changed = false. While the report is
-- pending, a different date corrects it. After an administrator verifies it,
-- only an administrator can correct the date.
create function public.report_pet_death(p_pet_id uuid, p_death_date date, p_note text default null)
returns table(death_record_id uuid, review_status text, life_status text, status_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
  v_guardianship uuid;
  v_open public.pet_death_records;
  v_id uuid;
  v_rev integer;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_death_date is null then
    raise exception 'The date of death is required' using errcode = '22023';
  end if;
  if p_death_date > current_date then
    raise exception 'The date of death cannot be in the future' using errcode = '22023';
  end if;
  if not private.is_active_guardian(p_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;

  select * into v_pet from public.pets p where p.id = p_pet_id for update;
  select g.id into v_guardianship from public.guardianships g
  where g.pet_id = p_pet_id and g.guardian_id = v_user and g.relationship = 'primary'
    and g.status = 'active' and g.ended_at is null;
  if v_guardianship is null then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  if v_pet.record_status = 'withdrawn' then
    raise exception 'This pet record is not active' using errcode = '23514';
  end if;
  if coalesce(v_pet.birth_date, v_pet.approximate_birth_date) is not null
     and p_death_date < coalesce(v_pet.birth_date, v_pet.approximate_birth_date) then
    raise exception 'The date of death is before the pet''s birth date' using errcode = '22023';
  end if;

  select * into v_open from public.pet_death_records d
  where d.pet_id = p_pet_id and d.review_status in ('pending', 'verified')
  for update;

  if v_open.id is not null then
    if v_open.death_date = p_death_date then
      return query select v_open.id, v_open.review_status, v_pet.life_status, v_pet.status_revision, false;
      return;
    end if;
    if v_open.review_status = 'verified' then
      raise exception 'An administrator verified this death; ask an administrator to correct the date' using errcode = '23514';
    end if;
    update public.pet_death_records d set death_date = p_death_date,
      guardian_note = coalesce(left(nullif(trim(p_note), ''), 1000), d.guardian_note)
    where d.id = v_open.id;
    perform private.db1b_move_transitions(v_open.id, p_death_date);
    perform private.db1b_log_pet_event(p_pet_id, 'death_report_corrected', v_user, 'guardian', v_guardianship, v_open.id,
                                       v_open.death_date::text, p_death_date::text, null);
    return query select v_open.id, v_open.review_status, v_pet.life_status, v_pet.status_revision, true;
    return;
  end if;

  insert into public.pet_death_records(pet_id, reported_by, reporter_guardianship_id, death_date, guardian_note, is_demo)
  values (p_pet_id, v_user, v_guardianship, p_death_date, left(nullif(trim(p_note), ''), 1000), v_pet.is_demo)
  returning id into v_id;

  -- Data only: one transition per guardianship active at the time of the report.
  insert into public.pet_compassionate_transitions(pet_id, guardianship_id, guardian_id, death_record_id,
                                                   starts_on, ends_on, is_demo)
  select p_pet_id, g.id, g.guardian_id, v_id, p_death_date, (p_death_date + interval '1 year')::date, v_pet.is_demo
  from public.guardianships g
  where g.pet_id = p_pet_id and g.status = 'active' and g.ended_at is null;

  perform private.db1b_log_pet_event(p_pet_id, 'death_reported', v_user, 'guardian', v_guardianship, v_id,
                                     null, p_death_date::text, null);
  v_rev := private.db1b_set_life_status(p_pet_id, 'deceased', v_user, 'guardian', v_id, 'death_reported');

  return query select v_id, 'pending'::text, 'deceased'::text, v_rev, true;
end $$;

-------------------------------------------------------------------------------
-- 6. Withdraw a pending report (active primary Guardian)
-------------------------------------------------------------------------------
create function public.withdraw_pet_death_report(p_death_record_id uuid, p_reason text default null)
returns table(review_status text, life_status text, status_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_rec public.pet_death_records;
  v_pet public.pets;
  v_rev integer;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select d.pet_id into v_pet_id from public.pet_death_records d where d.id = p_death_record_id;
  if v_pet_id is null or not private.is_active_guardian(v_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  select * into v_pet from public.pets p where p.id = v_pet_id for update;
  if not private.is_active_guardian(v_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  select * into v_rec from public.pet_death_records d where d.id = p_death_record_id for update;
  if v_rec.review_status = 'withdrawn' then
    return query select v_rec.review_status, v_pet.life_status, v_pet.status_revision, false;
    return;
  end if;
  if v_rec.review_status <> 'pending' then
    raise exception 'Only a pending report can be withdrawn; ask an administrator' using errcode = '23514';
  end if;

  update public.pet_death_records d
  set review_status = 'withdrawn', withdrawn_at = clock_timestamp(), withdrawn_by = v_user
  where d.id = v_rec.id;
  perform private.db1b_cancel_transitions(v_rec.id, 'death_report_withdrawn');
  perform private.db1b_log_pet_event(v_pet_id, 'death_report_withdrawn', v_user, 'guardian', null, v_rec.id,
                                     'pending', 'withdrawn', nullif(trim(p_reason), ''));
  v_rev := private.db1b_set_life_status(v_pet_id, 'living', v_user, 'guardian', v_rec.id, 'death_report_withdrawn');
  return query select 'withdrawn'::text, 'living'::text, v_rev, true;
end $$;

-------------------------------------------------------------------------------
-- 7. Administrator review
-------------------------------------------------------------------------------
-- verify: pending -> verified (optionally correcting the date). On a verified
-- record, verify with a different date corrects it.
-- reject: pending -> rejected, with a note; the pet returns to living and the
-- transition rows are cancelled.
create function public.review_pet_death_report(
  p_death_record_id uuid,
  p_decision text,
  p_death_date date default null,
  p_note text default null
) returns table(review_status text, life_status text, status_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_rec public.pet_death_records;
  v_pet public.pets;
  v_date date;
  v_rev integer;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('verify', 'reject') then
    raise exception 'Decision must be verify or reject' using errcode = '22023';
  end if;
  if p_decision = 'reject' and coalesce(trim(p_note), '') = '' then
    raise exception 'A note is required to reject a report' using errcode = '22023';
  end if;
  if p_death_date is not null and p_death_date > current_date then
    raise exception 'The date of death cannot be in the future' using errcode = '22023';
  end if;
  select d.pet_id into v_pet_id from public.pet_death_records d where d.id = p_death_record_id;
  if v_pet_id is null then
    raise exception 'Death record not found' using errcode = '42501';
  end if;
  select * into v_pet from public.pets p where p.id = v_pet_id for update;
  select * into v_rec from public.pet_death_records d where d.id = p_death_record_id for update;
  v_date := coalesce(p_death_date, v_rec.death_date);

  if p_decision = 'verify' then
    if v_rec.review_status = 'verified' and v_date = v_rec.death_date then
      return query select v_rec.review_status, v_pet.life_status, v_pet.status_revision, false;
      return;
    end if;
    if v_rec.review_status not in ('pending', 'verified') then
      raise exception 'This report is closed' using errcode = '23514';
    end if;
    update public.pet_death_records d
    set review_status = 'verified',
        verified_at = coalesce(d.verified_at, clock_timestamp()),
        reviewed_by = v_user, reviewed_at = clock_timestamp(),
        review_note = coalesce(left(nullif(trim(p_note), ''), 1000), d.review_note),
        death_date = v_date
    where d.id = v_rec.id;
    if v_date <> v_rec.death_date then
      perform private.db1b_move_transitions(v_rec.id, v_date);
      perform private.db1b_log_pet_event(v_pet_id, 'death_report_corrected', v_user, 'platform_admin', null, v_rec.id,
                                         v_rec.death_date::text, v_date::text, nullif(trim(p_note), ''));
    end if;
    if v_rec.review_status = 'pending' then
      perform private.db1b_log_pet_event(v_pet_id, 'death_verified', v_user, 'platform_admin', null, v_rec.id,
                                         'pending', 'verified', nullif(trim(p_note), ''));
    end if;
    -- A pending report already set the pet to deceased; this keeps it so.
    v_rev := private.db1b_set_life_status(v_pet_id, 'deceased', v_user, 'platform_admin', v_rec.id, 'death_verified');
    return query select 'verified'::text, 'deceased'::text, v_rev, true;
    return;
  end if;

  if v_rec.review_status = 'rejected' then
    return query select v_rec.review_status, v_pet.life_status, v_pet.status_revision, false;
    return;
  end if;
  if v_rec.review_status <> 'pending' then
    raise exception 'Only a pending report can be rejected' using errcode = '23514';
  end if;
  update public.pet_death_records d
  set review_status = 'rejected', reviewed_by = v_user, reviewed_at = clock_timestamp(),
      review_note = left(trim(p_note), 1000)
  where d.id = v_rec.id;
  perform private.db1b_cancel_transitions(v_rec.id, 'death_report_rejected');
  perform private.db1b_log_pet_event(v_pet_id, 'death_rejected', v_user, 'platform_admin', null, v_rec.id,
                                     'pending', 'rejected', trim(p_note));
  v_rev := private.db1b_set_life_status(v_pet_id, 'living', v_user, 'platform_admin', v_rec.id, 'death_rejected');
  return query select 'rejected'::text, 'living'::text, v_rev, true;
end $$;

-------------------------------------------------------------------------------
-- 8. Grants
-------------------------------------------------------------------------------
revoke all on function public.report_pet_death(uuid, date, text) from public, anon;
revoke all on function public.withdraw_pet_death_report(uuid, text) from public, anon;
revoke all on function public.review_pet_death_report(uuid, text, date, text) from public, anon;
grant execute on function public.report_pet_death(uuid, date, text) to authenticated;
grant execute on function public.withdraw_pet_death_report(uuid, text) to authenticated;
grant execute on function public.review_pet_death_report(uuid, text, date, text) to authenticated;

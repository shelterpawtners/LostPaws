-- DB-1 slice B (#253), part 4 of 4: the canonical adoption record.
--
-- One verified adoption record per pet, fed by two verification paths, each
-- kept as a source row with its own provenance:
--   * shelter_confirmation: a shelter confirms by token
--     (respond_to_adoption_verification, unchanged). A trigger on the request
--     records it; provenance shelter_verified.
--   * administrator_evidence_review: the primary Guardian submits adoption
--     evidence and a platform administrator verifies it; provenance
--     platform_admin.
-- When both paths report a date, the source with the higher provenance trust
-- rank sets the canonical date; any disagreement is kept as date_conflict
-- and in the history, never silently dropped.
--
-- Not changed here: pets.shelter_confirmed_at (legacy flag set by the shelter
-- path), certified eligibility, claims and rewards. Nothing reads the
-- canonical record for eligibility yet.

-------------------------------------------------------------------------------
-- 1. Tables
-------------------------------------------------------------------------------
create table public.pet_adoption_records (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  record_status text not null default 'verified' check (record_status in ('verified', 'revoked')),
  adoption_date date,
  shelter_name text not null check (btrim(shelter_name) <> '' and char_length(shelter_name) <= 200),
  shelter_organization_id uuid references public.organizations(id) on delete set null,
  first_verification_path text not null
    check (first_verification_path in ('shelter_confirmation', 'administrator_evidence_review')),
  date_provenance_code text references public.provenance_types(code),
  date_conflict boolean not null default false,
  verified_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 1000),
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((record_status = 'revoked') = (revoked_at is not null)),
  check ((adoption_date is null) = (date_provenance_code is null))
);
create unique index pet_adoption_records_one_verified on public.pet_adoption_records(pet_id)
  where record_status = 'verified';
create index pet_adoption_records_pet on public.pet_adoption_records(pet_id);

create table public.adoption_evidence_reviews (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  submitted_by uuid references public.profiles(id) on delete set null,
  submitter_guardianship_id uuid references public.guardianships(id) on delete set null,
  shelter_name text not null check (btrim(shelter_name) <> '' and char_length(shelter_name) <= 200),
  claimed_adoption_date date,
  evidence_kind text not null
    check (evidence_kind in ('adoption_contract', 'adoption_receipt', 'shelter_letter', 'microchip_transfer', 'other')),
  evidence_path text check (evidence_path is null or char_length(evidence_path) <= 500),
  guardian_note text check (guardian_note is null or char_length(guardian_note) <= 1000),
  review_status text not null default 'pending' check (review_status in ('pending', 'verified', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  verified_adoption_date date,
  shelter_organization_id uuid references public.organizations(id) on delete set null,
  adoption_record_id uuid references public.pet_adoption_records(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((review_status = 'pending') = (reviewed_at is null)),
  check (review_status <> 'verified' or adoption_record_id is not null)
);
create unique index adoption_evidence_reviews_one_pending on public.adoption_evidence_reviews(pet_id)
  where review_status = 'pending';
create index adoption_evidence_reviews_queue on public.adoption_evidence_reviews(created_at) where review_status = 'pending';

create table public.pet_adoption_record_sources (
  id uuid primary key default gen_random_uuid(),
  adoption_record_id uuid not null references public.pet_adoption_records(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  verification_path text not null check (verification_path in ('shelter_confirmation', 'administrator_evidence_review')),
  provenance_code text not null references public.provenance_types(code),
  adoption_verification_request_id uuid unique references public.adoption_verification_requests(id) on delete set null,
  adoption_evidence_review_id uuid unique references public.adoption_evidence_reviews(id) on delete set null,
  reported_adoption_date date,
  shelter_name text,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz not null,
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(adoption_verification_request_id, adoption_evidence_review_id) <= 1),
  check (adoption_verification_request_id is null or verification_path = 'shelter_confirmation'),
  check (adoption_evidence_review_id is null or verification_path = 'administrator_evidence_review')
);
create index pet_adoption_record_sources_record on public.pet_adoption_record_sources(adoption_record_id);

create trigger pet_adoption_records_touch before update on public.pet_adoption_records
  for each row execute function private.touch();
create trigger adoption_evidence_reviews_touch before update on public.adoption_evidence_reviews
  for each row execute function private.touch();
create trigger pet_adoption_record_sources_no_update before update on public.pet_adoption_record_sources
  for each row execute function private.block_all_mutation();

comment on table public.pet_adoption_records is
  'Canonical adoption record: at most one verified record per pet. Fed by shelter confirmation and by administrator-reviewed evidence; each contribution is a row in pet_adoption_record_sources. Not yet used for eligibility.';
comment on column public.pet_adoption_records.date_provenance_code is
  'Provenance of the source that set adoption_date (highest trust rank wins).';
comment on column public.pet_adoption_records.date_conflict is
  'True when verified sources reported different adoption dates. Kept for administrator follow-up.';
comment on table public.adoption_evidence_reviews is
  'Adoption evidence submitted by the primary Guardian for administrator review. evidence_path names an object in the private adoption-evidence bucket under the submitter''s own folder.';

-------------------------------------------------------------------------------
-- 2. RLS (read-only to clients)
-------------------------------------------------------------------------------
alter table public.pet_adoption_records enable row level security;
alter table public.adoption_evidence_reviews enable row level security;
alter table public.pet_adoption_record_sources enable row level security;
revoke all on table public.pet_adoption_records from anon, authenticated;
revoke all on table public.adoption_evidence_reviews from anon, authenticated;
revoke all on table public.pet_adoption_record_sources from anon, authenticated;
grant select on table public.pet_adoption_records to authenticated, service_role;
grant select on table public.adoption_evidence_reviews to authenticated, service_role;
grant select on table public.pet_adoption_record_sources to authenticated, service_role;

create policy pet_adoption_records_read on public.pet_adoption_records for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or private.is_platform_admin());
create policy pet_adoption_record_sources_read on public.pet_adoption_record_sources for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or private.is_platform_admin());
create policy adoption_evidence_reviews_read on public.adoption_evidence_reviews for select to authenticated
  using (submitted_by = (select auth.uid())
         or private.is_active_guardian(pet_id, (select auth.uid()), array['primary'])
         or private.is_platform_admin());

-- Administrators read evidence files to review them. Guardians keep reading
-- and adding only their own folder (existing policies).
create policy adoption_evidence_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'adoption-evidence' and private.is_platform_admin());

-------------------------------------------------------------------------------
-- 3. Internal: record or corroborate the canonical adoption
-------------------------------------------------------------------------------
-- Caller must already hold the pet row lock (lock order: pet, then record).
create function private.db1b_record_adoption(
  p_pet_id uuid, p_path text, p_provenance text,
  p_request_id uuid, p_review_id uuid,
  p_adoption_date date, p_shelter_name text, p_verified_by uuid, p_verified_at timestamptz
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_rec public.pet_adoption_records;
  v_is_demo boolean;
  v_new_rank smallint;
  v_old_rank smallint;
  v_role text := case when p_path = 'shelter_confirmation' then 'shelter' else 'platform_admin' end;
begin
  select p.is_demo into v_is_demo from public.pets p where p.id = p_pet_id;
  select * into v_rec from public.pet_adoption_records r
  where r.pet_id = p_pet_id and r.record_status = 'verified' for update;

  if v_rec.id is null then
    insert into public.pet_adoption_records(pet_id, adoption_date, shelter_name, first_verification_path,
                                            date_provenance_code, verified_at, is_demo)
    values (p_pet_id, p_adoption_date, coalesce(nullif(btrim(p_shelter_name), ''), 'Unknown shelter'), p_path,
            case when p_adoption_date is not null then p_provenance end, p_verified_at, v_is_demo)
    returning * into v_rec;
    perform private.db1b_log_pet_event(p_pet_id, 'adoption_recorded', p_verified_by, v_role, null, v_rec.id,
                                       null, p_path, null);
  else
    select t.trust_rank into v_new_rank from public.provenance_types t where t.code = p_provenance;
    select t.trust_rank into v_old_rank from public.provenance_types t where t.code = v_rec.date_provenance_code;
    update public.pet_adoption_records r
    set date_conflict = r.date_conflict or (r.adoption_date is not null and p_adoption_date is not null
                                            and r.adoption_date <> p_adoption_date),
        adoption_date = case when p_adoption_date is not null
                              and (r.adoption_date is null or v_new_rank > coalesce(v_old_rank, -1))
                             then p_adoption_date else r.adoption_date end,
        date_provenance_code = case when p_adoption_date is not null
                                     and (r.adoption_date is null or v_new_rank > coalesce(v_old_rank, -1))
                                    then p_provenance else r.date_provenance_code end
    where r.id = v_rec.id;
    perform private.db1b_log_pet_event(p_pet_id, 'adoption_corroborated', p_verified_by, v_role, null, v_rec.id,
                                       v_rec.adoption_date::text,
                                       (select r.adoption_date::text from public.pet_adoption_records r where r.id = v_rec.id),
                                       p_path);
  end if;

  insert into public.pet_adoption_record_sources(adoption_record_id, pet_id, verification_path, provenance_code,
                                                 adoption_verification_request_id, adoption_evidence_review_id,
                                                 reported_adoption_date, shelter_name, verified_by, verified_at, is_demo)
  values (v_rec.id, p_pet_id, p_path, p_provenance, p_request_id, p_review_id, p_adoption_date,
          nullif(btrim(p_shelter_name), ''), p_verified_by, p_verified_at, v_is_demo);
  return v_rec.id;
end $$;
revoke all on function private.db1b_record_adoption(uuid, text, text, uuid, uuid, date, text, uuid, timestamptz)
  from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Shelter path: a confirmed request feeds the canonical record
-------------------------------------------------------------------------------
create function private.db1b_on_adoption_request_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Same lock order as the administrator path: the pet first.
  perform 1 from public.pets p where p.id = new.pet_id for update;
  if exists (select 1 from public.pet_adoption_record_sources s where s.adoption_verification_request_id = new.id) then
    return null;
  end if;
  perform private.db1b_record_adoption(new.pet_id, 'shelter_confirmation', 'shelter_verified', new.id, null,
                                       new.response_adoption_date, new.shelter_name, null,
                                       coalesce(new.responded_at, clock_timestamp()));
  return null;
end $$;
revoke all on function private.db1b_on_adoption_request_confirmed() from public, anon, authenticated;

create trigger adoption_verification_requests_db1b_canonical
  after update of status on public.adoption_verification_requests
  for each row when (new.status = 'confirmed' and old.status is distinct from 'confirmed')
  execute function private.db1b_on_adoption_request_confirmed();

-- Backfill: requests that shelters already confirmed, in response order.
do $$
declare
  r record;
begin
  for r in
    select q.id, q.pet_id, q.response_adoption_date, q.shelter_name, q.responded_at
    from public.adoption_verification_requests q
    where q.status = 'confirmed'
      and not exists (select 1 from public.pet_adoption_record_sources s where s.adoption_verification_request_id = q.id)
    order by q.responded_at nulls last, q.created_at
  loop
    perform private.db1b_record_adoption(r.pet_id, 'shelter_confirmation', 'shelter_verified', r.id, null,
                                         r.response_adoption_date, r.shelter_name, null,
                                         coalesce(r.responded_at, clock_timestamp()));
  end loop;
end $$;

-------------------------------------------------------------------------------
-- 5. Administrator path: evidence submission and review
-------------------------------------------------------------------------------
create function public.submit_adoption_evidence(
  p_pet_id uuid,
  p_shelter_name text,
  p_evidence_kind text,
  p_claimed_adoption_date date default null,
  p_evidence_path text default null,
  p_note text default null
) returns table(evidence_review_id uuid, review_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
  v_guardianship uuid;
  v_pending public.adoption_evidence_reviews;
  v_path text := nullif(btrim(p_evidence_path), '');
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(btrim(p_shelter_name), '') = '' then
    raise exception 'Shelter or rescue name is required' using errcode = '22023';
  end if;
  if p_evidence_kind is null or p_evidence_kind not in
     ('adoption_contract', 'adoption_receipt', 'shelter_letter', 'microchip_transfer', 'other') then
    raise exception 'Unknown evidence kind' using errcode = '22023';
  end if;
  if p_claimed_adoption_date is not null and p_claimed_adoption_date > current_date then
    raise exception 'The adoption date cannot be in the future' using errcode = '22023';
  end if;
  if v_path is not null and (split_part(v_path, '/', 1) <> v_user::text or v_path like '%..%'
                             or char_length(v_path) > 500 or split_part(v_path, '/', 2) = '') then
    raise exception 'The evidence file must be in your own adoption-evidence folder' using errcode = '22023';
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
  if exists (select 1 from public.pet_adoption_records r where r.pet_id = p_pet_id and r.record_status = 'verified') then
    raise exception 'This adoption is already verified' using errcode = '23514';
  end if;

  select * into v_pending from public.adoption_evidence_reviews e
  where e.pet_id = p_pet_id and e.review_status = 'pending' for update;
  if v_pending.id is not null then
    if v_pending.shelter_name = btrim(p_shelter_name) and v_pending.evidence_kind = p_evidence_kind
       and v_pending.claimed_adoption_date is not distinct from p_claimed_adoption_date
       and v_pending.evidence_path is not distinct from v_path then
      return query select v_pending.id, v_pending.review_status, false;
      return;
    end if;
    raise exception 'Adoption evidence is already awaiting review' using errcode = '23505';
  end if;

  insert into public.adoption_evidence_reviews(pet_id, submitted_by, submitter_guardianship_id, shelter_name,
                                               claimed_adoption_date, evidence_kind, evidence_path, guardian_note, is_demo)
  values (p_pet_id, v_user, v_guardianship, btrim(p_shelter_name), p_claimed_adoption_date, p_evidence_kind, v_path,
          left(nullif(btrim(p_note), ''), 1000), v_pet.is_demo)
  returning id into v_id;
  perform private.db1b_log_pet_event(p_pet_id, 'adoption_evidence_submitted', v_user, 'guardian', v_guardianship, v_id,
                                     null, p_evidence_kind, null);
  return query select v_id, 'pending'::text, true;
end $$;

create function public.review_adoption_evidence(
  p_evidence_review_id uuid,
  p_decision text,
  p_adoption_date date default null,
  p_note text default null,
  p_shelter_organization_id uuid default null
) returns table(review_status text, adoption_record_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_rev public.adoption_evidence_reviews;
  v_date date;
  v_record uuid;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('verify', 'reject') then
    raise exception 'Decision must be verify or reject' using errcode = '22023';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required to reject evidence' using errcode = '22023';
  end if;
  if p_adoption_date is not null and p_adoption_date > current_date then
    raise exception 'The adoption date cannot be in the future' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  select e.pet_id into v_pet_id from public.adoption_evidence_reviews e where e.id = p_evidence_review_id;
  if v_pet_id is null then
    raise exception 'Evidence review not found' using errcode = '42501';
  end if;

  perform 1 from public.pets p where p.id = v_pet_id for update;
  select * into v_rev from public.adoption_evidence_reviews e where e.id = p_evidence_review_id for update;
  if v_rev.review_status <> 'pending' then
    if (p_decision = 'verify' and v_rev.review_status = 'verified')
       or (p_decision = 'reject' and v_rev.review_status = 'rejected') then
      return query select v_rev.review_status, v_rev.adoption_record_id, false;
      return;
    end if;
    raise exception 'This evidence has already been reviewed' using errcode = '23514';
  end if;

  if p_decision = 'reject' then
    update public.adoption_evidence_reviews e
    set review_status = 'rejected', reviewed_by = v_user, reviewed_at = clock_timestamp(), review_note = left(btrim(p_note), 1000)
    where e.id = v_rev.id;
    perform private.db1b_log_pet_event(v_pet_id, 'adoption_evidence_reviewed', v_user, 'platform_admin', null, v_rev.id,
                                       'pending', 'rejected', btrim(p_note));
    return query select 'rejected'::text, null::uuid, true;
    return;
  end if;

  v_date := coalesce(p_adoption_date, v_rev.claimed_adoption_date);
  v_record := private.db1b_record_adoption(v_pet_id, 'administrator_evidence_review', 'platform_admin', null, v_rev.id,
                                           v_date, v_rev.shelter_name, v_user, clock_timestamp());
  if p_shelter_organization_id is not null then
    update public.pet_adoption_records r
    set shelter_organization_id = coalesce(r.shelter_organization_id, p_shelter_organization_id)
    where r.id = v_record;
  end if;
  update public.adoption_evidence_reviews e
  set review_status = 'verified', reviewed_by = v_user, reviewed_at = clock_timestamp(),
      review_note = left(nullif(btrim(p_note), ''), 1000), verified_adoption_date = v_date,
      shelter_organization_id = p_shelter_organization_id, adoption_record_id = v_record
  where e.id = v_rev.id;
  perform private.db1b_log_pet_event(v_pet_id, 'adoption_evidence_reviewed', v_user, 'platform_admin', null, v_rev.id,
                                     'pending', 'verified', nullif(btrim(p_note), ''));
  return query select 'verified'::text, v_record, true;
end $$;

-------------------------------------------------------------------------------
-- 6. Administrator revocation of the canonical record
-------------------------------------------------------------------------------
create function public.revoke_pet_adoption_record(p_adoption_record_id uuid, p_reason text)
returns table(record_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_rec public.pet_adoption_records;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  select r.pet_id into v_pet_id from public.pet_adoption_records r where r.id = p_adoption_record_id;
  if v_pet_id is null then
    raise exception 'Adoption record not found' using errcode = '42501';
  end if;
  perform 1 from public.pets p where p.id = v_pet_id for update;
  select * into v_rec from public.pet_adoption_records r where r.id = p_adoption_record_id for update;
  if v_rec.record_status = 'revoked' then
    return query select v_rec.record_status, false;
    return;
  end if;
  update public.pet_adoption_records r
  set record_status = 'revoked', revoked_at = clock_timestamp(), revoked_by = v_user, revoke_reason = left(btrim(p_reason), 1000)
  where r.id = v_rec.id;
  perform private.db1b_log_pet_event(v_pet_id, 'adoption_revoked', v_user, 'platform_admin', null, v_rec.id,
                                     'verified', 'revoked', btrim(p_reason));
  return query select 'revoked'::text, true;
end $$;

-------------------------------------------------------------------------------
-- 7. Grants
-------------------------------------------------------------------------------
revoke all on function public.submit_adoption_evidence(uuid, text, text, date, text, text) from public, anon;
revoke all on function public.review_adoption_evidence(uuid, text, date, text, uuid) from public, anon;
revoke all on function public.revoke_pet_adoption_record(uuid, text) from public, anon;
grant execute on function public.submit_adoption_evidence(uuid, text, text, date, text, text) to authenticated;
grant execute on function public.review_adoption_evidence(uuid, text, date, text, uuid) to authenticated;
grant execute on function public.revoke_pet_adoption_record(uuid, text) to authenticated;

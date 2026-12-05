-- DB-1 slice B (#253), part 1 of 4: guardianship foundation and policy switch.
-- Milestone DB-1 on `integration` only. Not part of R1; no hosted apply.
--
-- D-042 defaults: one primary Guardian per pet, optional co-Guardians, transfer
-- by invitation. No dispute or legal semantics are built: the legacy
-- `disputed` status value stays valid but nothing sets it.
--
-- This part:
--   1. guardianships: surrogate id, start/end reason and actor, one active
--      primary per pet, status/end consistency for new writes;
--   2. pets: server-owned life status, record status and revisions;
--   3. pet_guardian_events: the append-only Guardian lifecycle history;
--   4. existing pet and guardianship policies switched to
--      private.is_active_guardian (same relationship rules as before, plus
--      status = 'active');
--   5. direct client inserts of guardianships (guardian_add) and pets (pet_add)
--      removed: onboarding and the invitation RPCs are the only creators;
--   6. save_guardian_onboarding_pet records its start reason and refuses a
--      resubmission by someone who is no longer the pet's primary Guardian.

-------------------------------------------------------------------------------
-- 1. Guardianships: identity, reasons, actors and one active primary
-------------------------------------------------------------------------------
alter table public.guardianships
  add column id uuid not null default gen_random_uuid(),
  add column start_reason text,
  add column started_by uuid references public.profiles(id) on delete set null,
  add column end_reason text,
  add column ended_by uuid references public.profiles(id) on delete set null,
  add column invitation_id uuid;

alter table public.guardianships add constraint guardianships_id_key unique (id);

-- Existing rows predate reasons. They are labelled `legacy`, never guessed.
update public.guardianships set start_reason = 'legacy' where start_reason is null;
update public.guardianships set end_reason = 'legacy' where ended_at is not null and end_reason is null;

-- Direct server-side writes (seed, service role, maintenance) that state no
-- reason are labelled `server`. Clients cannot insert guardianships at all.
alter table public.guardianships alter column start_reason set default 'server';
alter table public.guardianships alter column start_reason set not null;
alter table public.guardianships add constraint guardianships_start_reason_check
  check (start_reason in ('legacy', 'server', 'onboarding', 'invitation', 'transfer', 'administrator'));
alter table public.guardianships add constraint guardianships_end_reason_check
  check (end_reason is null or end_reason in ('legacy', 'server', 'left', 'removed_by_primary', 'transferred', 'promoted', 'administrator'));

-- A direct server-side write that ends a guardianship without stating why is
-- labelled `server`, mirroring the start reason. The RPCs always state it.
create function private.db1b_guardianship_reason_default() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.ended_at is not null and new.end_reason is null then
    new.end_reason := 'server';
  end if;
  return new;
end $$;
revoke all on function private.db1b_guardianship_reason_default() from public, anon, authenticated;
create trigger guardianships_db1b_reason_default before insert or update on public.guardianships
  for each row execute function private.db1b_guardianship_reason_default();
-- An ended guardianship says so in both status and end date, with a reason.
-- NOT VALID: enforced for every new or changed row; existing rows are checked
-- at release rehearsal against a production schema and data dump.
alter table public.guardianships add constraint guardianships_end_state_check
  check ((status = 'ended') = (ended_at is not null) and (ended_at is null) = (end_reason is null)) not valid;

-- D-042: at most one open primary guardianship per pet.
create unique index guardianships_one_open_primary
  on public.guardianships(pet_id) where relationship = 'primary' and ended_at is null;
create index guardianships_pet_open on public.guardianships(pet_id) where ended_at is null;

comment on column public.guardianships.start_reason is
  'How the guardianship began: onboarding, invitation (co-Guardian), transfer (new primary), administrator, server (direct server-side write) or legacy. Server-owned.';
comment on column public.guardianships.end_reason is
  'Why it ended: left, removed_by_primary, transferred (former primary), promoted (co-Guardian who became primary), administrator, server (direct server-side write) or legacy. Server-owned.';

-------------------------------------------------------------------------------
-- 2. Pets: life status, record status and revisions (server-owned)
-------------------------------------------------------------------------------
alter table public.pets
  add column life_status text not null default 'living' check (life_status in ('living', 'deceased')),
  add column life_status_changed_at timestamptz,
  add column record_status text not null default 'active' check (record_status in ('active', 'archived', 'withdrawn')),
  add column record_status_changed_at timestamptz,
  add column status_revision integer not null default 0 check (status_revision >= 0),
  add column guardianship_revision integer not null default 0 check (guardianship_revision >= 0);

comment on column public.pets.life_status is
  'living or deceased. Written only by the death-report RPCs. A Guardian report sets deceased at once; an administrator may verify or reject it.';
comment on column public.pets.record_status is
  'active, archived (by the primary Guardian) or withdrawn (administrator only). Written only by set_pet_record_status.';
comment on column public.pets.status_revision is 'Increments on every life or record status change.';
comment on column public.pets.guardianship_revision is
  'Increments on every guardianship change for this pet, so concurrent Guardian operations serialize on the pet row.';

-- Direct client writes may never set these columns, platform administrators
-- included: administrators use the review RPCs, which are audited.
create function private.db1b_guard_pet_status_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.life_status is distinct from 'living'
       or new.record_status is distinct from 'active'
       or new.life_status_changed_at is not null
       or new.record_status_changed_at is not null
       or new.status_revision <> 0
       or new.guardianship_revision <> 0 then
      raise exception 'Life and record status are set by the server' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.life_status is distinct from old.life_status
     or new.life_status_changed_at is distinct from old.life_status_changed_at
     or new.record_status is distinct from old.record_status
     or new.record_status_changed_at is distinct from old.record_status_changed_at
     or new.status_revision is distinct from old.status_revision
     or new.guardianship_revision is distinct from old.guardianship_revision then
    raise exception 'Life and record status are set by the server' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.db1b_guard_pet_status_fields() from public, anon, authenticated;

create trigger pets_db1b_status_fields before insert or update on public.pets
  for each row execute function private.db1b_guard_pet_status_fields();

-------------------------------------------------------------------------------
-- 3. Guardian lifecycle history (append-only)
-------------------------------------------------------------------------------
create table public.pet_guardian_events (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  event_type text not null check (event_type in (
    'guardianship_started', 'guardianship_ended',
    'invitation_created', 'invitation_accepted', 'invitation_declined', 'invitation_revoked',
    'record_status_changed', 'life_status_changed',
    'death_reported', 'death_report_corrected', 'death_report_withdrawn', 'death_verified', 'death_rejected',
    'adoption_recorded', 'adoption_corroborated', 'adoption_revoked',
    'adoption_evidence_submitted', 'adoption_evidence_reviewed')),
  guardianship_id uuid references public.guardianships(id) on delete set null,
  related_id uuid,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null check (actor_role in ('guardian', 'invitee', 'platform_admin', 'shelter', 'system')),
  from_value text,
  to_value text,
  reason text check (reason is null or char_length(reason) <= 1000),
  is_demo boolean not null default false,
  occurred_at timestamptz not null default clock_timestamp()
);
create index pet_guardian_events_pet_time on public.pet_guardian_events(pet_id, occurred_at desc);
create index pet_guardian_events_actor on public.pet_guardian_events(actor_id);
create index pet_guardian_events_guardianship on public.pet_guardian_events(guardianship_id);

comment on table public.pet_guardian_events is
  'Append-only Guardian lifecycle history: guardianship start/end, invitations, life and record status, death reports and adoption verification. Written only by definer RPCs and triggers. related_id points at the invitation, death record, adoption record or evidence review named by event_type.';

-- History rows are never edited. Deletion happens only by pet cascade (no
-- client has a delete privilege).
create trigger pet_guardian_events_no_update before update on public.pet_guardian_events
  for each row execute function private.block_all_mutation();

-- Internal writer used by every DB-1 B RPC. Not callable by clients.
create function private.db1b_log_pet_event(
  p_pet_id uuid, p_event_type text, p_actor_id uuid, p_actor_role text,
  p_guardianship_id uuid default null, p_related_id uuid default null,
  p_from text default null, p_to text default null, p_reason text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.pet_guardian_events(pet_id, event_type, guardianship_id, related_id, actor_id, actor_role,
                                         from_value, to_value, reason, is_demo)
  select p_pet_id, p_event_type, p_guardianship_id, p_related_id, p_actor_id, p_actor_role,
         p_from, p_to, left(p_reason, 1000), p.is_demo
  from public.pets p where p.id = p_pet_id
  returning id into v_id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor_id, 'pet_' || p_event_type, 'pet', p_pet_id, 'success',
          jsonb_strip_nulls(jsonb_build_object('event_id', v_id, 'guardianship_id', p_guardianship_id,
            'related_id', p_related_id, 'from', p_from, 'to', p_to, 'actor_role', p_actor_role)));
  return v_id;
end $$;
revoke all on function private.db1b_log_pet_event(uuid, text, uuid, text, uuid, uuid, text, text, text)
  from public, anon, authenticated;

alter table public.pet_guardian_events enable row level security;
revoke all on table public.pet_guardian_events from anon, authenticated;
grant select on table public.pet_guardian_events to authenticated, service_role;

-------------------------------------------------------------------------------
-- 4. Policy switch to the shared active-Guardian predicate
-------------------------------------------------------------------------------
-- Policies evaluate with the caller's rights, so signed-in clients need EXECUTE.
-- The `private` schema is not exposed through the Data API, so this does not
-- make the predicate callable as an endpoint.
grant execute on function private.is_active_guardian(uuid, uuid, text[]) to authenticated;

create policy pet_guardian_events_read on public.pet_guardian_events for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or private.is_platform_admin());

-- Guardianships: each person sees their own rows (current and past); the
-- active primary also sees the pet's other guardianships so they can manage
-- co-Guardians.
drop policy guardian_read on public.guardianships;
create policy guardian_read on public.guardianships for select to authenticated
  using (guardian_id = (select auth.uid())
         or private.is_active_guardian(pet_id, (select auth.uid()), array['primary']));

-- guardian_add let any pet creator insert a guardianship directly. Removed:
-- only save_guardian_onboarding_pet and the invitation RPCs create them.
drop policy guardian_add on public.guardianships;
revoke insert, update, delete, truncate on table public.guardianships from anon, authenticated;

-- Pets: read by active Guardians only. The former `created_by` clause would
-- keep a former primary reading the pet after a transfer.
drop policy pet_read on public.pets;
create policy pet_read on public.pets for select to authenticated
  using (private.is_active_guardian(id, (select auth.uid()), array['primary', 'co_guardian']));

drop policy pet_edit on public.pets;
create policy pet_edit on public.pets for update to authenticated
  using (private.is_active_guardian(id, (select auth.uid()), array['primary']))
  with check (private.is_active_guardian(id, (select auth.uid()), array['primary']));

-- Pets are created only by save_guardian_onboarding_pet (which also creates
-- the guardianship). A direct insert would leave a pet with no Guardian.
drop policy pet_add on public.pets;
revoke insert, delete, truncate on table public.pets from anon, authenticated;

drop policy pet_identifiers_guardian_read on public.pet_identifiers;
create policy pet_identifiers_guardian_read on public.pet_identifiers for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian']));

drop policy pet_identifiers_guardian_add on public.pet_identifiers;
create policy pet_identifiers_guardian_add on public.pet_identifiers for insert to authenticated
  with check (created_by = (select auth.uid())
              and private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian']));

drop policy pet_external_guardian_read on public.pet_external_identifiers;
create policy pet_external_guardian_read on public.pet_external_identifiers for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian']));

drop policy lifecycle_guardian_read on public.pet_lifecycle_events;
create policy lifecycle_guardian_read on public.pet_lifecycle_events for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or (organization_id is not null
             and private.can_manage_org(organization_id, array['owner', 'administrator', 'publisher', 'member'])));

drop policy pet_media_context_read on public.pet_media;
create policy pet_media_context_read on public.pet_media for select to authenticated
  using ((media_context = 'passport'
          and private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian']))
      or (media_context = 'deal_moment' and created_by = (select auth.uid())
          and exists (select 1 from public.offer_claims c
                      where c.id = pet_media.claim_id and c.guardian_id = (select auth.uid()))));

drop policy pet_media_context_insert on public.pet_media;
create policy pet_media_context_insert on public.pet_media for insert to authenticated
  with check ((media_context = 'passport' and created_by = (select auth.uid())
               and private.is_active_guardian(pet_id, (select auth.uid()), array['primary']))
           or (media_context = 'deal_moment' and created_by = (select auth.uid())
               and exists (select 1 from public.offer_claims c
                           where c.id = pet_media.claim_id and c.guardian_id = (select auth.uid())
                             and c.pet_id = pet_media.pet_id and c.pet_id is not null)));

drop policy pet_media_context_update on public.pet_media;
create policy pet_media_context_update on public.pet_media for update to authenticated
  using ((media_context = 'passport'
          and private.is_active_guardian(pet_id, (select auth.uid()), array['primary']))
      or (media_context = 'deal_moment' and created_by = (select auth.uid())
          and exists (select 1 from public.offer_claims c
                      where c.id = pet_media.claim_id and c.guardian_id = (select auth.uid()))))
  with check ((media_context = 'passport'
               and private.is_active_guardian(pet_id, (select auth.uid()), array['primary']))
           or (media_context = 'deal_moment' and created_by = (select auth.uid())
               and exists (select 1 from public.offer_claims c
                           where c.id = pet_media.claim_id and c.guardian_id = (select auth.uid())
                             and c.pet_id = pet_media.pet_id)));

-- Pet photo objects: the folder's second segment is the pet id. A folder that
-- is not a uuid never matches (and never raises a cast error).
drop policy active_guardian_pet_photo_read on storage.objects;
create policy active_guardian_pet_photo_read on storage.objects for select to authenticated
  using (bucket_id = 'pet-photos' and array_length(storage.foldername(name), 1) >= 2
         and private.is_active_guardian(
               case when (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                    then ((storage.foldername(name))[2])::uuid end,
               (select auth.uid()), array['primary', 'co_guardian']));

drop policy primary_guardian_pet_photo_delete on storage.objects;
create policy primary_guardian_pet_photo_delete on storage.objects for delete to authenticated
  using (bucket_id = 'pet-photos' and array_length(storage.foldername(name), 1) >= 2
         and (storage.foldername(name))[1] = ((select auth.uid()))::text
         and private.is_active_guardian(
               case when (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                    then ((storage.foldername(name))[2])::uuid end,
               (select auth.uid()), array['primary']));

-------------------------------------------------------------------------------
-- 5. Onboarding: the one Guardian-facing creator of pets and guardianships
-------------------------------------------------------------------------------
-- Same signature and behaviour, plus:
--   * the guardianship records start_reason 'onboarding' and its actor;
--   * a resubmission (same submission id) by someone who is no longer the
--     pet's active primary Guardian is refused instead of editing a pet that
--     now belongs to someone else, or opening a second primary.
create or replace function public.save_guardian_onboarding_pet(
  p_submission_id uuid,
  p_name text,
  p_species text,
  p_adopted boolean default false,
  p_shelter_name text default null,
  p_shelter_email text default null,
  p_shelter_phone text default null,
  p_shelter_social text default null,
  p_adoption_date date default null,
  p_adoption_name text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_pet uuid;
  v_guardianship uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_submission_id is null then
    raise exception 'Submission identifier is required' using errcode = '22023';
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_species), '') = '' then
    raise exception 'Pet name and species are required' using errcode = '22023';
  end if;
  if p_adopted and coalesce(trim(p_shelter_name), '') = '' then
    raise exception 'Shelter name is required for adoption confirmation' using errcode = '22023';
  end if;
  if p_adopted and nullif(trim(p_shelter_email), '') is null
    and nullif(trim(p_shelter_phone), '') is null
    and nullif(trim(p_shelter_social), '') is null then
    raise exception 'Provide a shelter email, phone, or website/social profile' using errcode = '22023';
  end if;

  -- A resubmission: authorize first, then lock the pet and check again.
  select p.id into v_pet from public.pets p
  where p.created_by = v_user and p.onboarding_submission_id = p_submission_id;
  if v_pet is not null then
    if not private.is_active_guardian(v_pet, v_user, array['primary']) then
      raise exception 'Primary Guardian authority is required' using errcode = '42501';
    end if;
    perform 1 from public.pets where id = v_pet for update;
    if not private.is_active_guardian(v_pet, v_user, array['primary']) then
      raise exception 'Primary Guardian authority is required' using errcode = '42501';
    end if;
  end if;

  insert into public.pets(created_by, name, species, adopted_self_reported, onboarding_submission_id)
  values (v_user, trim(p_name), trim(p_species), coalesce(p_adopted, false), p_submission_id)
  on conflict (created_by, onboarding_submission_id) where onboarding_submission_id is not null
  do update set name = excluded.name, species = excluded.species,
    adopted_self_reported = excluded.adopted_self_reported, updated_at = now()
  returning id into v_pet;

  insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, started_by)
  values (v_pet, v_user, 'primary', 'active', clock_timestamp(), 'onboarding', v_user)
  on conflict (pet_id, guardian_id) where ended_at is null do nothing
  returning id into v_guardianship;

  if v_guardianship is not null then
    update public.pets set guardianship_revision = guardianship_revision + 1 where id = v_pet;
    perform private.db1b_log_pet_event(v_pet, 'guardianship_started', v_user, 'guardian', v_guardianship,
                                       null, null, 'primary', 'onboarding');
  end if;

  if p_adopted and not exists (
    select 1 from public.adoption_verification_requests
    where pet_id = v_pet and requested_by = v_user and status in ('draft', 'submitted')
  ) then
    insert into public.adoption_verification_requests(
      pet_id, requested_by, shelter_name, shelter_email, shelter_phone,
      shelter_website_or_social, approximate_adoption_date, pet_name_at_adoption,
      contact_consent_at, status
    ) values (
      v_pet, v_user, trim(p_shelter_name), nullif(trim(p_shelter_email), ''),
      nullif(trim(p_shelter_phone), ''), nullif(trim(p_shelter_social), ''),
      p_adoption_date, nullif(trim(p_adoption_name), ''), now(), 'submitted'
    );
  end if;

  return v_pet;
end $$;

revoke all on function public.save_guardian_onboarding_pet(uuid, text, text, boolean, text, text, text, text, date, text) from public, anon;
grant execute on function public.save_guardian_onboarding_pet(uuid, text, text, boolean, text, text, text, text, date, text) to authenticated;

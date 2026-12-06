-- DB-1 slice C (#253): Phase 3 health-record tables, SCHEMA ONLY.
-- Owner-approved narrowly under OD-002 (#325, 2026-12-05): schema-only work on
-- `integration` with RLS and tests. NOT authorized: Phase 3 UI, production
-- apply, data collection or sharing, certification. This file must be left
-- out of every production release until a separate privacy and security
-- approval (#355 CLAUDE-11).
--
-- Design (D-042):
--   * Health records are Guardian-entered in the MVP and practice-attested
--     later: every record carries author_kind, source_kind, provenance and a
--     verification status; nothing here verifies or attests anything.
--   * Deleting an account keeps the records; the author is replaced by an
--     anonymous marker (author_profile_id set to null, author_kind kept).
--   * Private by default: only the pet's active Guardians (primary and
--     co-Guardians) can read; no anonymous, partner, shelter, practice or
--     public access, no sharing grants, no projection to offers or marketing,
--     and no client writes (writer operations are a later, separately
--     approved packet). Platform administrators get no clinical read here
--     (#355 CLAUDE-12).
--   * Veterinary practices are organizations of type veterinary_provider;
--     practitioners belong to one practice.
--   * Integration staging (source connections, import batches, mapping
--     versions) builds on source_systems; platform administrators read it.

-------------------------------------------------------------------------------
-- 1. Veterinary practitioners (V02); practices are organizations (V01)
-------------------------------------------------------------------------------
create table public.veterinary_practitioners (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  credential text check (credential is null or char_length(credential) <= 80),
  license_region text check (license_region is null or char_length(license_region) <= 80),
  status text not null default 'active' check (status in ('active', 'inactive')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id)
);
create index veterinary_practitioners_org_idx on public.veterinary_practitioners(organization_id);
create index veterinary_practitioners_profile_idx on public.veterinary_practitioners(profile_id) where profile_id is not null;

-- Practitioners name their practice in organization_id; clinical records in
-- veterinary_organization_id. Either must be a veterinary practice.
create function private.slice_c_guard_veterinary_organization() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_org uuid := case when tg_table_name = 'veterinary_practitioners' then (to_jsonb(new)->>'organization_id')::uuid
                     else (to_jsonb(new)->>'veterinary_organization_id')::uuid end;
begin
  if v_org is not null and not exists (
       select 1 from public.organizations o where o.id = v_org and o.organization_type_code = 'veterinary_provider') then
    raise exception 'A veterinary record names a veterinary practice' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.slice_c_guard_veterinary_organization() from public, anon, authenticated;
create trigger veterinary_practitioners_practice before insert or update of organization_id on public.veterinary_practitioners
  for each row execute function private.slice_c_guard_veterinary_organization();

-------------------------------------------------------------------------------
-- 2. Integration staging (S04 / S09)
-------------------------------------------------------------------------------
create table public.health_source_connections (
  id uuid primary key default gen_random_uuid(),
  source_system_id uuid not null references public.source_systems(id) on delete restrict,
  organization_id uuid references public.organizations(id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'retired')),
  created_by uuid references public.profiles(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index health_source_connections_source_idx on public.health_source_connections(source_system_id);
create index health_source_connections_org_idx on public.health_source_connections(organization_id) where organization_id is not null;

create table public.health_mapping_versions (
  id uuid primary key default gen_random_uuid(),
  source_system_id uuid not null references public.source_systems(id) on delete restrict,
  version integer not null check (version > 0),
  mapping jsonb not null default '{}'::jsonb check (jsonb_typeof(mapping) = 'object'),
  status text not null default 'draft' check (status in ('draft', 'active', 'retired')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (source_system_id, version)
);

create table public.health_import_batches (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.health_source_connections(id) on delete restrict,
  mapping_version_id uuid references public.health_mapping_versions(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed', 'cancelled')),
  records_received integer not null default 0 check (records_received >= 0),
  records_created integer not null default 0 check (records_created >= 0),
  records_rejected integer not null default 0 check (records_rejected >= 0),
  error_summary text check (error_summary is null or char_length(error_summary) <= 2000),
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check (completed_at is null or started_at is null or completed_at >= started_at)
);
create index health_import_batches_connection_idx on public.health_import_batches(connection_id);
create index health_import_batches_mapping_idx on public.health_import_batches(mapping_version_id) where mapping_version_id is not null;

-------------------------------------------------------------------------------
-- 3. Clinical records. Every table shares the same authorship, source,
--    provenance, verification and scope columns.
-------------------------------------------------------------------------------
create table public.pet_clinical_encounters (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_kind text not null default 'visit' check (encounter_kind in ('visit', 'emergency', 'surgery', 'telehealth', 'other')),
  encounter_on date not null,
  reason text check (reason is null or char_length(reason) <= 500),
  summary text check (summary is null or char_length(summary) <= 4000),
  veterinary_organization_id uuid references public.organizations(id) on delete set null,
  practitioner_id uuid references public.veterinary_practitioners(id) on delete set null,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pet_id)
);

create table public.pet_vaccinations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  vaccine_name text not null check (char_length(btrim(vaccine_name)) between 1 and 160),
  vaccine_code text check (vaccine_code is null or char_length(vaccine_code) <= 80),
  administered_on date not null,
  expires_on date,
  lot_number text check (lot_number is null or char_length(lot_number) <= 80),
  veterinary_organization_id uuid references public.organizations(id) on delete set null,
  practitioner_id uuid references public.veterinary_practitioners(id) on delete set null,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- An encounter link stays on the same pet.
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id),
  check (expires_on is null or expires_on >= administered_on)
);

create table public.pet_medications (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  medication_name text not null check (char_length(btrim(medication_name)) between 1 and 160),
  dose_text text check (dose_text is null or char_length(dose_text) <= 200),
  route text check (route is null or route in ('oral', 'topical', 'injection', 'inhaled', 'ophthalmic', 'otic', 'other')),
  frequency_text text check (frequency_text is null or char_length(frequency_text) <= 200),
  starts_on date,
  ends_on date,
  veterinary_organization_id uuid references public.organizations(id) on delete set null,
  practitioner_id uuid references public.veterinary_practitioners(id) on delete set null,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table public.pet_allergies (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  allergen text not null check (char_length(btrim(allergen)) between 1 and 160),
  reaction text check (reaction is null or char_length(reaction) <= 500),
  severity text not null default 'unknown' check (severity in ('mild', 'moderate', 'severe', 'unknown')),
  noted_on date,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pet_conditions (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  condition_name text not null check (char_length(btrim(condition_name)) between 1 and 160),
  condition_code text check (condition_code is null or char_length(condition_code) <= 80),
  clinical_status text not null default 'active' check (clinical_status in ('active', 'chronic', 'resolved')),
  onset_on date,
  resolved_on date,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id),
  check (resolved_on is null or onset_on is null or resolved_on >= onset_on),
  check ((clinical_status = 'resolved') or resolved_on is null)
);

-- Values are exact decimals in the stated unit; nothing is converted or derived.
create table public.pet_measurements (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  measurement_kind text not null check (measurement_kind in ('weight', 'temperature', 'heart_rate', 'respiratory_rate', 'body_condition_score')),
  value_numeric numeric(10, 3) not null check (value_numeric >= 0),
  unit text not null check (unit in ('kg', 'lb', 'celsius', 'fahrenheit', 'per_minute', 'score_9', 'score_5')),
  measured_at timestamptz not null,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id),
  check (
    (measurement_kind = 'weight' and unit in ('kg', 'lb'))
    or (measurement_kind = 'temperature' and unit in ('celsius', 'fahrenheit'))
    or (measurement_kind in ('heart_rate', 'respiratory_rate') and unit = 'per_minute')
    or (measurement_kind = 'body_condition_score' and unit in ('score_9', 'score_5')))
);

create table public.pet_care_records (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  care_kind text not null check (care_kind in ('dental', 'parasite_prevention', 'grooming', 'spay_neuter', 'microchip', 'other')),
  performed_on date not null,
  description text check (description is null or char_length(description) <= 2000),
  next_due_on date,
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id),
  check (next_due_on is null or next_due_on >= performed_on)
);

-- Document metadata only. No storage bucket is created here; the file store
-- and its access rules come with the separately approved writer packet.
create table public.pet_health_documents (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  document_kind text not null check (document_kind in ('visit_summary', 'vaccination_certificate', 'lab_result', 'invoice', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  document_on date,
  storage_path text check (storage_path is null or char_length(storage_path) <= 500),
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
  import_batch_id uuid references public.health_import_batches(id) on delete set null,
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (encounter_id, pet_id) references public.pet_clinical_encounters(id, pet_id)
);

-- Shared indexes and guards for the eight clinical tables.
do $clinical$
declare
  v_table text;
begin
  foreach v_table in array array['pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies',
                                 'pet_conditions','pet_measurements','pet_care_records','pet_health_documents'] loop
    execute format('create index %I on public.%I(pet_id)', v_table || '_pet_idx', v_table);
    execute format('create index %I on public.%I(author_profile_id) where author_profile_id is not null', v_table || '_author_idx', v_table);
    execute format('create index %I on public.%I(import_batch_id) where import_batch_id is not null', v_table || '_batch_idx', v_table);
    execute format('create index %I on public.%I(source_system_id) where source_system_id is not null', v_table || '_source_idx', v_table);
    -- An import names its source; a Guardian entry is Guardian-authored.
    execute format('alter table public.%I add constraint %I check ((source_kind = ''import'') = (source_system_id is not null))',
                   v_table, v_table || '_source_shape');
    execute format('alter table public.%I add constraint %I check (source_kind <> ''guardian_entered'' or author_kind = ''guardian'')',
                   v_table, v_table || '_guardian_entry_shape');
  end loop;
  foreach v_table in array array['pet_clinical_encounters','pet_vaccinations','pet_medications','pet_conditions',
                                 'pet_measurements','pet_care_records','pet_health_documents'] loop
    if v_table <> 'pet_clinical_encounters' then
      execute format('create index %I on public.%I(encounter_id) where encounter_id is not null', v_table || '_encounter_idx', v_table);
    end if;
  end loop;
  foreach v_table in array array['pet_clinical_encounters','pet_vaccinations','pet_medications'] loop
    execute format('create index %I on public.%I(veterinary_organization_id) where veterinary_organization_id is not null', v_table || '_practice_idx', v_table);
    execute format('create index %I on public.%I(practitioner_id) where practitioner_id is not null', v_table || '_practitioner_idx', v_table);
    execute format('create trigger %I before insert or update of veterinary_organization_id on public.%I for each row execute function private.slice_c_guard_veterinary_organization()',
                   v_table || '_practice', v_table);
  end loop;
end
$clinical$;

-------------------------------------------------------------------------------
-- 4. RLS and explicit grants: read-only, no anonymous access, no client writes
-------------------------------------------------------------------------------
alter table public.veterinary_practitioners enable row level security;
alter table public.health_source_connections enable row level security;
alter table public.health_mapping_versions enable row level security;
alter table public.health_import_batches enable row level security;
alter table public.pet_clinical_encounters enable row level security;
alter table public.pet_vaccinations enable row level security;
alter table public.pet_medications enable row level security;
alter table public.pet_allergies enable row level security;
alter table public.pet_conditions enable row level security;
alter table public.pet_measurements enable row level security;
alter table public.pet_care_records enable row level security;
alter table public.pet_health_documents enable row level security;

-- Practice members see their practice's practitioners.
create policy veterinary_practitioners_member_read on public.veterinary_practitioners for select to authenticated
  using (private.can_manage_org(organization_id, array['owner','administrator','publisher','member']));
-- Staging is platform-administrator only.
create policy health_source_connections_admin_read on public.health_source_connections for select to authenticated
  using ((select private.is_platform_admin()));
create policy health_mapping_versions_admin_read on public.health_mapping_versions for select to authenticated
  using ((select private.is_platform_admin()));
create policy health_import_batches_admin_read on public.health_import_batches for select to authenticated
  using ((select private.is_platform_admin()));

-- Clinical records: the pet's active Guardians only (primary and co-Guardians).
create policy pet_clinical_encounters_guardian_read on public.pet_clinical_encounters for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_vaccinations_guardian_read on public.pet_vaccinations for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_medications_guardian_read on public.pet_medications for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_allergies_guardian_read on public.pet_allergies for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_conditions_guardian_read on public.pet_conditions for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_measurements_guardian_read on public.pet_measurements for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_care_records_guardian_read on public.pet_care_records for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));
create policy pet_health_documents_guardian_read on public.pet_health_documents for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary','co_guardian']));

revoke all on table public.veterinary_practitioners, public.health_source_connections, public.health_mapping_versions,
  public.health_import_batches, public.pet_clinical_encounters, public.pet_vaccinations, public.pet_medications,
  public.pet_allergies, public.pet_conditions, public.pet_measurements, public.pet_care_records, public.pet_health_documents
  from public, anon, authenticated, service_role;
grant select on table public.veterinary_practitioners to authenticated;
grant select on table public.veterinary_practitioners to service_role;
grant select on table public.health_source_connections to authenticated;
grant select on table public.health_source_connections to service_role;
grant select on table public.health_mapping_versions to authenticated;
grant select on table public.health_mapping_versions to service_role;
grant select on table public.health_import_batches to authenticated;
grant select on table public.health_import_batches to service_role;
grant select on table public.pet_clinical_encounters to authenticated;
grant select on table public.pet_clinical_encounters to service_role;
grant select on table public.pet_vaccinations to authenticated;
grant select on table public.pet_vaccinations to service_role;
grant select on table public.pet_medications to authenticated;
grant select on table public.pet_medications to service_role;
grant select on table public.pet_allergies to authenticated;
grant select on table public.pet_allergies to service_role;
grant select on table public.pet_conditions to authenticated;
grant select on table public.pet_conditions to service_role;
grant select on table public.pet_measurements to authenticated;
grant select on table public.pet_measurements to service_role;
grant select on table public.pet_care_records to authenticated;
grant select on table public.pet_care_records to service_role;
grant select on table public.pet_health_documents to authenticated;
grant select on table public.pet_health_documents to service_role;

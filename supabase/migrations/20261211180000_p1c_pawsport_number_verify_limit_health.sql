-- PawsPort P1c (#558): owner decisions 3-5 on the P1 open questions
-- (#558 comment 7630130155). `integration` only; production, `main` and live
-- data stay owner-gated. Contract: docs/data/PAWSPORT-P1.md § P1c.
--   1. verify_pawsport_certificate gets an attempt limit (D5 pattern).
--   2. A server-issued PawsPort number per pet (`SP0001847`), stable for the
--      pet's life, shown by pawsport_view.
--   3. Allergies, medications and conditions: the slice C tables restored for
--      Guardian-entered records only (decision 3), RLS, RPC-only writes,
--      surfaced in pawsport_view under `health`.

-------------------------------------------------------------------------------
-- 1. Limited attempts on public certificate verification
-------------------------------------------------------------------------------
-- Every wrong or malformed code is recorded (`pawsport.verify_rejected`), keyed
-- by a digest of the caller: the user id when signed in, otherwise the first
-- X-Forwarded-For address. The raw address is never stored. After 10 wrong
-- codes by one caller in 15 minutes, or 1000 across everyone in an hour, the
-- call is refused: P0001 'Too many incorrect codes. Wait a few minutes and try
-- again.' (hint too_many_attempts). A correct code is never recorded.
create index audit_events_pawsport_verify_rejected_idx on private.audit_events(created_at)
  where action = 'pawsport.verify_rejected';

create function private.p1c_verify_caller_key() returns text
language plpgsql stable set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_headers jsonb;
  v_ip text;
begin
  if v_uid is not null then
    return encode(extensions.digest('user:' || v_uid::text, 'sha256'), 'hex');
  end if;
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  return encode(extensions.digest('ip:' || coalesce(v_ip, 'unknown'), 'sha256'), 'hex');
end $$;
revoke all on function private.p1c_verify_caller_key() from public, anon, authenticated;

create function private.p1c_assert_verify_allowed(p_key text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p1c_verify:' || p_key, 0));
  if (select count(*) from private.audit_events a
      where a.action = 'pawsport.verify_rejected' and a.created_at > now() - interval '15 minutes'
        and a.context ->> 'caller' = p_key) >= 10
     or (select count(*) from private.audit_events a
         where a.action = 'pawsport.verify_rejected' and a.created_at > now() - interval '1 hour') >= 1000 then
    raise exception 'Too many incorrect codes. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_attempts';
  end if;
end $$;
revoke all on function private.p1c_assert_verify_allowed(text) from public, anon, authenticated;

-- Same signature and answers as P1; now volatile (it records wrong codes), so
-- PostgREST callers use POST (the supabase.rpc default).
create or replace function public.verify_pawsport_certificate(p_code text)
returns table(certified boolean, shelter_name text, issued_on date, revoked boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_norm text := upper(regexp_replace(coalesce(left(p_code, 40), ''), '[^A-Za-z0-9]', '', 'g'));
  v_code text;
  v_cert public.pawsport_certificates;
  v_revoked boolean;
begin
  perform private.p1c_assert_verify_allowed(v_key);
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    v_code := 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4);
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = v_code and not c.is_demo;
  end if;
  if v_cert.id is null then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return query select false, null::text, null::date, null::boolean;
    return;
  end if;
  v_revoked := v_cert.status = 'revoked' or not exists (
    select 1 from public.pet_adoption_records r where r.id = v_cert.adoption_record_id and r.record_status = 'verified');
  return query select not v_revoked, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date, v_revoked;
end $$;
revoke all on function public.verify_pawsport_certificate(text) from public;
grant execute on function public.verify_pawsport_certificate(text) to anon, authenticated;

-------------------------------------------------------------------------------
-- 2. PawsPort number: `SP` + 7 digits, one per pet, issued by the server
-------------------------------------------------------------------------------
-- Kept off public.pets (which clients insert and edit) so no client can set
-- or change it. Never reused: the sequence only moves forward.
create sequence private.pawsport_number_seq start with 1001 no cycle;

create table public.pawsport_numbers (
  pet_id uuid primary key references public.pets(id) on delete cascade,
  pawsport_number text not null unique check (pawsport_number ~ '^SP[0-9]{7}$'),
  issued_at timestamptz not null default now()
);
alter table public.pawsport_numbers enable row level security;
-- No client reads or writes; pawsport_view is the read.
revoke all on table public.pawsport_numbers from public, anon, authenticated;
grant select on table public.pawsport_numbers to service_role;

create function private.p1c_issue_pawsport_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pawsport_numbers(pet_id, pawsport_number)
  values (new.id, 'SP' || lpad(nextval('private.pawsport_number_seq')::text, 7, '0'))
  on conflict (pet_id) do nothing;
  return new;
end $$;
revoke all on function private.p1c_issue_pawsport_number() from public, anon, authenticated;
create trigger pets_issue_pawsport_number after insert on public.pets
  for each row execute function private.p1c_issue_pawsport_number();

-- Backfill in creation order, so older pets get lower numbers.
insert into public.pawsport_numbers(pet_id, pawsport_number)
select p.id, 'SP' || lpad(nextval('private.pawsport_number_seq')::text, 7, '0')
from (select id from public.pets order by created_at, id) p
on conflict (pet_id) do nothing;

-- Immutable once issued.
create function private.p1c_keep_pawsport_number() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.pawsport_number is distinct from old.pawsport_number or new.pet_id is distinct from old.pet_id then
    raise exception 'The PawsPort number is set by the server' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.p1c_keep_pawsport_number() from public, anon, authenticated;
create trigger pawsport_numbers_fixed before update on public.pawsport_numbers
  for each row execute function private.p1c_keep_pawsport_number();

-------------------------------------------------------------------------------
-- 3. Allergies, medications, conditions (slice C shape, Guardian-entered)
-------------------------------------------------------------------------------
-- As in P1, the slice C columns that pointed at the unrestored staging and
-- practitioner tables (import_batch_id, practitioner_id) come back with them.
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
  external_record_id text check (external_record_id is null or char_length(external_record_id) <= 200),
  provenance_code text not null references public.provenance_types(code),
  verification_status text not null default 'unverified' check (verification_status in ('unverified', 'practice_attested', 'disputed')),
  record_status text not null default 'active' check (record_status in ('active', 'entered_in_error', 'superseded')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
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
  author_kind text not null check (author_kind in ('guardian', 'practice', 'import', 'administrator')),
  author_profile_id uuid references public.profiles(id) on delete set null,
  source_kind text not null check (source_kind in ('guardian_entered', 'practice_record', 'import')),
  source_system_id uuid references public.source_systems(id) on delete restrict,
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

do $health$
declare
  v_table text;
begin
  foreach v_table in array array['pet_allergies', 'pet_medications', 'pet_conditions'] loop
    execute format('create index %I on public.%I(pet_id)', v_table || '_pet_idx', v_table);
    execute format('create index %I on public.%I(author_profile_id) where author_profile_id is not null', v_table || '_author_idx', v_table);
    execute format('create index %I on public.%I(source_system_id) where source_system_id is not null', v_table || '_source_idx', v_table);
    execute format('create index %I on public.%I(provenance_code)', v_table || '_provenance_idx', v_table);
    execute format('alter table public.%I add constraint %I check ((source_kind = ''import'') = (source_system_id is not null))',
                   v_table, v_table || '_source_shape');
    execute format('alter table public.%I add constraint %I check (source_kind <> ''guardian_entered'' or author_kind = ''guardian'')',
                   v_table, v_table || '_guardian_entry_shape');
    execute format('alter table public.%I enable row level security', v_table);
    execute format('create policy %I on public.%I for select to authenticated using (
                      private.is_active_guardian(pet_id, (select auth.uid()), array[''primary'', ''co_guardian''])
                      or (select private.is_platform_admin()))', v_table || '_guardian_read', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', v_table);
    execute format('grant select on table public.%I to authenticated, service_role', v_table);
  end loop;
  foreach v_table in array array['pet_medications', 'pet_conditions'] loop
    execute format('create index %I on public.%I(encounter_id, pet_id) where encounter_id is not null', v_table || '_encounter_idx', v_table);
  end loop;
end
$health$;
create index pet_medications_practice_idx on public.pet_medications(veterinary_organization_id)
  where veterinary_organization_id is not null;
create trigger pet_medications_practice before insert or update of veterinary_organization_id on public.pet_medications
  for each row execute function private.p1_guard_veterinary_organization();

-- Guardian entry: one item. Any active Guardian (as visits). Recorded as
-- Guardian-entered and unverified.
--   allergy:    allergen*, reaction, severity (mild|moderate|severe|unknown), noted_on
--   medication: name*, dose, frequency, route, starts_on, ends_on
--   condition:  name*, status (active|chronic|resolved), onset_on, resolved_on
create function public.save_pet_health_item(p_pet_id uuid, p_kind text, p_item jsonb)
returns table(item_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pet public.pets;
  v_id uuid;
  v_text text;
begin
  select p.* into v_pet from public.pets p where p.id = p_pet_id;
  if v_uid is null or v_pet.id is null
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Only the pet''s Guardians can add health details' using errcode = '42501';
  end if;
  if p_item is null or jsonb_typeof(p_item) <> 'object' then
    raise exception 'p_item must be an object' using errcode = '22023';
  end if;

  if p_kind = 'allergy' then
    perform private.p1_only_keys(p_item, array['allergen', 'reaction', 'severity', 'noted_on']);
    v_text := coalesce(private.p1_text(p_item, 'severity', 20), 'unknown');
    if v_text not in ('mild', 'moderate', 'severe', 'unknown') then
      raise exception 'severity must be mild, moderate, severe or unknown' using errcode = '22023';
    end if;
    if private.p1_text(p_item, 'allergen', 160) is null then
      raise exception 'allergen is required' using errcode = '22023';
    end if;
    insert into public.pet_allergies(pet_id, allergen, reaction, severity, noted_on,
      author_kind, author_profile_id, source_kind, provenance_code, is_demo)
    values (p_pet_id, private.p1_text(p_item, 'allergen', 160), private.p1_text(p_item, 'reaction', 500), v_text,
      private.p1_date(p_item, 'noted_on'), 'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo)
    returning id into v_id;
  elsif p_kind = 'medication' then
    perform private.p1_only_keys(p_item, array['name', 'dose', 'frequency', 'route', 'starts_on', 'ends_on']);
    v_text := private.p1_text(p_item, 'route', 20);
    if v_text is not null and v_text not in ('oral', 'topical', 'injection', 'inhaled', 'ophthalmic', 'otic', 'other') then
      raise exception 'route must be oral, topical, injection, inhaled, ophthalmic, otic or other' using errcode = '22023';
    end if;
    if private.p1_text(p_item, 'name', 160) is null then
      raise exception 'name is required' using errcode = '22023';
    end if;
    insert into public.pet_medications(pet_id, medication_name, dose_text, frequency_text, route, starts_on, ends_on,
      author_kind, author_profile_id, source_kind, provenance_code, is_demo)
    values (p_pet_id, private.p1_text(p_item, 'name', 160), private.p1_text(p_item, 'dose', 200),
      private.p1_text(p_item, 'frequency', 200), v_text, private.p1_date(p_item, 'starts_on'), private.p1_date(p_item, 'ends_on'),
      'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo)
    returning id into v_id;
  elsif p_kind = 'condition' then
    perform private.p1_only_keys(p_item, array['name', 'status', 'onset_on', 'resolved_on']);
    v_text := coalesce(private.p1_text(p_item, 'status', 20), 'active');
    if v_text not in ('active', 'chronic', 'resolved') then
      raise exception 'status must be active, chronic or resolved' using errcode = '22023';
    end if;
    if private.p1_text(p_item, 'name', 160) is null then
      raise exception 'name is required' using errcode = '22023';
    end if;
    insert into public.pet_conditions(pet_id, condition_name, clinical_status, onset_on, resolved_on,
      author_kind, author_profile_id, source_kind, provenance_code, is_demo)
    values (p_pet_id, private.p1_text(p_item, 'name', 160), v_text, private.p1_date(p_item, 'onset_on'),
      private.p1_date(p_item, 'resolved_on'), 'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo)
    returning id into v_id;
  else
    raise exception 'p_kind must be allergy, medication or condition' using errcode = '22023';
  end if;
  return query select v_id;
end $$;
revoke all on function public.save_pet_health_item(uuid, text, jsonb) from public, anon;
grant execute on function public.save_pet_health_item(uuid, text, jsonb) to authenticated;

-- Corrections are append-oriented, as visits: marked entered_in_error, never
-- deleted. Its author while still an active Guardian, the primary Guardian or
-- an administrator.
create function public.mark_pet_health_item_entered_in_error(p_kind text, p_item_id uuid)
returns table(record_status text, changed boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_table text;
  v_pet_id uuid;
  v_author uuid;
  v_status text;
begin
  v_table := case p_kind when 'allergy' then 'pet_allergies' when 'medication' then 'pet_medications'
                         when 'condition' then 'pet_conditions' end;
  if v_table is null then
    raise exception 'p_kind must be allergy, medication or condition' using errcode = '22023';
  end if;
  execute format('select pet_id, author_profile_id, record_status from public.%I where id = $1 for update', v_table)
    into v_pet_id, v_author, v_status using p_item_id;
  if v_uid is null or v_pet_id is null or not (
       private.is_platform_admin()
       or private.is_active_guardian(v_pet_id, v_uid, array['primary'])
       or (v_author = v_uid and private.is_active_guardian(v_pet_id, v_uid, array['co_guardian']))) then
    raise exception 'Only the item''s author, the primary Guardian or an administrator can change this item' using errcode = '42501';
  end if;
  if v_status = 'entered_in_error' then
    return query select v_status, false;
    return;
  end if;
  execute format('update public.%I set record_status = ''entered_in_error'', updated_at = now() where id = $1', v_table)
    using p_item_id;
  return query select 'entered_in_error'::text, true;
end $$;
revoke all on function public.mark_pet_health_item_entered_in_error(text, uuid) from public, anon;
grant execute on function public.mark_pet_health_item_entered_in_error(text, uuid) to authenticated;

-------------------------------------------------------------------------------
-- 4. pawsport_view: add pawsport_number and health
-------------------------------------------------------------------------------
-- P1's view, unchanged, plus two top-level keys. Wrapped so the P1 body stays
-- the single definition of the rest of the shape.
alter function public.pawsport_view(uuid) rename to p1_pawsport_view_base;
alter function public.p1_pawsport_view_base(uuid) set schema private;
revoke all on function private.p1_pawsport_view_base(uuid) from public, anon, authenticated;

create function public.pawsport_view(p_pet_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_base jsonb;
begin
  -- Raises 42501 for anyone who is not an active Guardian or administrator.
  v_base := private.p1_pawsport_view_base(p_pet_id);
  return v_base || jsonb_build_object(
    'pawsport_number', (select n.pawsport_number from public.pawsport_numbers n where n.pet_id = p_pet_id),
    'health', jsonb_build_object(
      'allergies', coalesce((
        select jsonb_agg(jsonb_build_object('item_id', a.id, 'allergen', a.allergen, 'reaction', a.reaction,
                                            'severity', a.severity, 'noted_on', a.noted_on,
                                            'source_kind', a.source_kind, 'verification_status', a.verification_status)
                         order by a.allergen)
        from public.pet_allergies a where a.pet_id = p_pet_id and a.record_status = 'active'), '[]'::jsonb),
      'medications', coalesce((
        select jsonb_agg(jsonb_build_object('item_id', m.id, 'name', m.medication_name, 'dose', m.dose_text,
                                            'frequency', m.frequency_text, 'route', m.route,
                                            'starts_on', m.starts_on, 'ends_on', m.ends_on,
                                            'current', m.ends_on is null or m.ends_on >= current_date,
                                            'source_kind', m.source_kind, 'verification_status', m.verification_status)
                         order by (m.ends_on is null or m.ends_on >= current_date) desc, m.medication_name)
        from public.pet_medications m where m.pet_id = p_pet_id and m.record_status = 'active'), '[]'::jsonb),
      'conditions', coalesce((
        select jsonb_agg(jsonb_build_object('item_id', c.id, 'name', c.condition_name, 'status', c.clinical_status,
                                            'onset_on', c.onset_on, 'resolved_on', c.resolved_on,
                                            'source_kind', c.source_kind, 'verification_status', c.verification_status)
                         order by (c.clinical_status = 'resolved'), c.condition_name)
        from public.pet_conditions c where c.pet_id = p_pet_id and c.record_status = 'active'), '[]'::jsonb)));
end $$;
revoke all on function public.pawsport_view(uuid) from public, anon;
grant execute on function public.pawsport_view(uuid) to authenticated;

comment on table public.pawsport_numbers is
  'PawsPort P1c (#558): one server-issued, immutable PawsPort number per pet (SP + 7 digits). No client access; read through pawsport_view.';
comment on table public.pet_allergies is
  'PawsPort P1c (#558): slice C shape, Guardian-entered only for now (decision 3). Written by save_pet_health_item.';
comment on table public.pet_medications is
  'PawsPort P1c (#558): slice C shape, Guardian-entered only for now (decision 3). Written by save_pet_health_item.';
comment on table public.pet_conditions is
  'PawsPort P1c (#558): slice C shape, Guardian-entered only for now (decision 3). Written by save_pet_health_item.';

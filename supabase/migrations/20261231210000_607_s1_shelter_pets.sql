-- #607 packet S1: shelter pets, from shelter entry to the Guardian.
-- Owner rules, 2026-12-30 (#607 comment 8234917302): a pet is a certified
-- shelter pet the moment a verified shelter enters it. That creates the pet
-- profile and its ShelterCARD, tied to the shelter. When the named Guardian
-- accepts, that same pet and card become theirs and the shelter link stays.
--
-- Model. private.shelter_pets is the shelter's custody record. The pet itself
-- (public.pets) has no guardianship while the shelter holds it, so no client
-- can read or edit it directly: staff work through the RPCs here. The custody
-- record keeps the shelter's own copy of the facts. It is frozen at transfer,
-- so nothing the Guardian changes later, and no Guardian identity, reaches the
-- shelter.
--
-- Certification. A ShelterCARD certificate may now stand on shelter custody
-- instead of an adoption record. No adoption is claimed before one happens:
-- pet_adoption_records is still written only at acceptance, which attaches the
-- record to the same certificate (same code, same card).
--
-- One path. record_adoption_activation (the current one-step form) now creates
-- the shelter pet too, and accept transfers it. Adoptions already open or
-- accepted are given custody records below.
--
-- Not here: staff claiming offers (S5), pledge routing (M), sending email (S2),
-- photos, returns to a shelter, and moving a card between shelters.
-- Lock order: organization, shelter pet, activation, token, pet.

-------------------------------------------------------------------------------
-- 1. Tables
-------------------------------------------------------------------------------
create table private.shelter_pets (
  id uuid primary key default gen_random_uuid(),
  shelter_organization_id uuid not null references public.organizations(id) on delete restrict,
  pet_id uuid not null references public.pets(id) on delete cascade,
  -- The shelter's client may send its own id so a retry never adds twice.
  request_id uuid,
  created_by uuid references public.profiles(id) on delete set null,
  custody_status text not null default 'in_care' check (custody_status in ('in_care', 'adopted', 'withdrawn')),
  custody_started_at timestamptz not null default clock_timestamp(),
  custody_ended_at timestamptz,
  adoptable_at timestamptz,
  adoptable_by uuid references public.profiles(id) on delete set null,
  pet_name text not null check (btrim(pet_name) <> '' and char_length(pet_name) <= 100),
  species text not null check (btrim(species) <> '' and char_length(species) <= 50),
  breed text check (breed is null or char_length(breed) <= 100),
  sex text check (sex is null or sex in ('female', 'male', 'unknown')),
  approximate_birth_date date,
  microchip_number text check (microchip_number is null or microchip_number ~ '^[0-9A-Z]{9,15}$'),
  source_animal_id text check (source_animal_id is null or (btrim(source_animal_id) <> '' and char_length(source_animal_id) <= 100)),
  report_card jsonb not null default '{}'::jsonb check (jsonb_typeof(report_card) = 'object'),
  report_card_updated_at timestamptz,
  -- Goes up when a certified fact changes, so staff see what to certify again.
  facts_revision integer not null default 1 check (facts_revision >= 1),
  withdrawn_by uuid references public.profiles(id) on delete set null,
  withdraw_reason text check (withdraw_reason is null or char_length(withdraw_reason) <= 1000),
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint shelter_pets_request unique (shelter_organization_id, request_id),
  check ((custody_status = 'in_care') = (custody_ended_at is null)),
  check (custody_status <> 'withdrawn' or withdraw_reason is not null)
);
create unique index shelter_pets_one_custody on private.shelter_pets(pet_id) where custody_status = 'in_care';
create index shelter_pets_pet on private.shelter_pets(pet_id);
create index shelter_pets_shelter_list on private.shelter_pets(shelter_organization_id, created_at desc);
create index shelter_pets_created_by on private.shelter_pets(created_by);
create index shelter_pets_adoptable_by on private.shelter_pets(adoptable_by);
create index shelter_pets_withdrawn_by on private.shelter_pets(withdrawn_by);
create trigger shelter_pets_touch before update on private.shelter_pets
  for each row execute function private.touch();
comment on table private.shelter_pets is
  '#607 S1: a pet a verified shelter entered, with the shelter''s own copy of its facts. Frozen when the pet moves to its Guardian. Holds no Guardian data. RPCs only.';

-- PLACEHOLDER, like the CL-07 consent bases: codes only. The wording a staff
-- member certifies, and the health fact wording, wait for legal approval.
create table private.shelter_certification_statements (
  version text primary key check (version ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  decision_status text not null default 'placeholder' check (decision_status in ('placeholder', 'approved')),
  is_active boolean not null default true,
  note text not null,
  created_at timestamptz not null default clock_timestamp()
);
insert into private.shelter_certification_statements(version, note) values
  ('shelter-pet-v1', 'PLACEHOLDER (#607): a staff member states that the pet is in the shelter''s care and that the facts are the shelter''s own. Wording and legal review not decided.');

-- Append-only: who certified which facts, when, and under which statement.
create table private.shelter_pet_certifications (
  id uuid primary key default gen_random_uuid(),
  shelter_pet_id uuid not null references private.shelter_pets(id) on delete cascade,
  certified_by uuid references public.profiles(id) on delete set null,
  certified_at timestamptz not null default clock_timestamp(),
  statement_version text not null references private.shelter_certification_statements(version),
  facts_revision integer not null,
  pet_facts jsonb not null check (jsonb_typeof(pet_facts) = 'object'),
  report_card jsonb not null check (jsonb_typeof(report_card) = 'object'),
  health_facts jsonb not null default '[]'::jsonb check (jsonb_typeof(health_facts) = 'array')
);
create index shelter_pet_certifications_latest on private.shelter_pet_certifications(shelter_pet_id, certified_at desc);
create index shelter_pet_certifications_by on private.shelter_pet_certifications(certified_by);
create index shelter_pet_certifications_statement on private.shelter_pet_certifications(statement_version);
comment on column private.shelter_pet_certifications.health_facts is
  'Facts the shelter reported, each with a date: [{"fact","reported_on"}]. Not a medical history and not a guarantee. Returned only to that shelter''s staff and platform administrators until the wording is legally approved (#607).';

create function private.s1_certification_append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Only a deleted staff account may clear certified_by.
  if new.certified_by is null and to_jsonb(new) - 'certified_by' = to_jsonb(old) - 'certified_by' then
    return new;
  end if;
  raise exception 'Record is append-only';
end $$;
create trigger shelter_pet_certifications_append_only before update on private.shelter_pet_certifications
  for each row execute function private.s1_certification_append_only();

alter table private.shelter_pets enable row level security;
alter table private.shelter_certification_statements enable row level security;
alter table private.shelter_pet_certifications enable row level security;
revoke all on table private.shelter_pets, private.shelter_certification_statements, private.shelter_pet_certifications
  from public, anon, authenticated;

alter table private.adoption_activations
  add column shelter_pet_id uuid references private.shelter_pets(id) on delete set null,
  add column email_corrections smallint not null default 0 check (email_corrections between 0 and 5);
-- One Guardian at a time.
create unique index adoption_activations_one_open_per_shelter_pet on private.adoption_activations(shelter_pet_id)
  where status in ('staged', 'invited', 'conflict', 'accepted');
create index adoption_activations_shelter_pet on private.adoption_activations(shelter_pet_id, created_at desc);

alter table public.pawsport_certificates
  alter column adoption_record_id drop not null,
  add column shelter_pet_id uuid references private.shelter_pets(id) on delete cascade,
  add constraint pawsport_certificates_basis_check check (adoption_record_id is not null or shelter_pet_id is not null);
create unique index pawsport_certificates_one_per_shelter_pet on public.pawsport_certificates(shelter_pet_id)
  where shelter_pet_id is not null;
comment on column public.pawsport_certificates.shelter_pet_id is
  '#607 S1: the shelter custody the card was issued on. The adoption record is attached to the same card when the Guardian accepts, and governs from then on.';

-------------------------------------------------------------------------------
-- 2. The certificate: issued at entry, kept at adoption
-------------------------------------------------------------------------------
-- The one rule for whether a card stands.
create function private.s1_certificate_stands(p_cert public.pawsport_certificates) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_cert.id is not null and p_cert.status = 'active' and case
    when p_cert.adoption_record_id is not null then exists (
      select 1 from public.pet_adoption_records r
      where r.id = p_cert.adoption_record_id and r.record_status = 'verified')
    else exists (
      select 1 from private.shelter_pets s
      where s.id = p_cert.shelter_pet_id and s.pet_id = p_cert.pet_id and s.custody_status = 'in_care') end
$$;

create or replace function private.p1_issue_certificate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.record_status = 'verified'
     and not exists (select 1 from public.pawsport_certificates c where c.adoption_record_id = new.id) then
    -- The card issued at shelter entry carries on, in whatever status it has:
    -- a revoked card is not replaced by adopting the pet.
    update public.pawsport_certificates c set adoption_record_id = new.id
    where c.pet_id = new.pet_id and c.adoption_record_id is null;
    if not found then
      insert into public.pawsport_certificates(pet_id, adoption_record_id, certificate_code, shelter_organization_id,
                                               shelter_name, issued_at, is_demo)
      values (new.pet_id, new.id, private.p1_new_certificate_code(), new.shelter_organization_id,
              new.shelter_name, new.verified_at, new.is_demo)
      on conflict (adoption_record_id) do nothing;
    end if;
  end if;
  return null;
end $$;

-- Adoption writers set the record's shelter just after inserting it, so cards
-- issued on an adoption never received it. Keep the link from now on, and
-- fill it in for adoptions already confirmed.
create function private.s1_certificate_shelter() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pawsport_certificates c set shelter_organization_id = new.shelter_organization_id
  where c.adoption_record_id = new.id and c.shelter_organization_id is null;
  return null;
end $$;
create trigger pet_adoption_records_certificate_shelter
  after update of shelter_organization_id on public.pet_adoption_records
  for each row when (new.shelter_organization_id is not null and old.shelter_organization_id is null)
  execute function private.s1_certificate_shelter();
update public.pawsport_certificates c set shelter_organization_id = r.shelter_organization_id
from public.pet_adoption_records r
where r.id = c.adoption_record_id and c.shelter_organization_id is null and r.shelter_organization_id is not null;

-- As P1c, with the shared rule for whether the card stands.
create or replace function public.verify_pawsport_certificate(p_code text)
returns table(certified boolean, shelter_name text, issued_on date, revoked boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_norm text := upper(regexp_replace(coalesce(left(p_code, 40), ''), '[^A-Za-z0-9]', '', 'g'));
  v_code text;
  v_cert public.pawsport_certificates;
  v_valid boolean;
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
  v_valid := private.s1_certificate_stands(v_cert);
  return query select v_valid, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date, not v_valid;
end $$;

-- As P1b, with the shared rule for whether the card stands.
create or replace function public.public_sheltercard(p_ref text)
returns table(status text, certificate_code text, shelter_name text, issued_on date,
              pet_name text, species text, breed text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_ref text := btrim(coalesce(left(p_ref, 40), ''));
  v_norm text := upper(regexp_replace(v_ref, '[^A-Za-z0-9]', '', 'g'));
  v_cert public.pawsport_certificates;
  v_pet public.pets;
  v_valid boolean;
begin
  perform private.p1c_assert_verify_allowed(v_key);
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4)
      and not c.is_demo;
  elsif v_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    -- A pet adopted more than once: the card that stands, else the latest.
    select c.* into v_cert from public.pawsport_certificates c
    where c.pet_id = v_ref::uuid and not c.is_demo
    order by private.s1_certificate_stands(c) desc, c.issued_at desc
    limit 1;
  end if;
  if v_cert.id is null then
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return query select 'unknown'::text, null::text, null::text, null::date, null::text, null::text, null::text;
    return;
  end if;
  v_valid := private.s1_certificate_stands(v_cert);
  -- Pet details only on a card that stands, for a pet whose record is in use.
  if v_valid then
    select p.* into v_pet from public.pets p
    where p.id = v_cert.pet_id and p.record_status = 'active' and p.life_status = 'living' and not p.is_demo;
  end if;
  return query select case when v_valid then 'certified' else 'withdrawn' end,
    v_cert.certificate_code, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date,
    v_pet.name, v_pet.species, v_pet.breed;
end $$;

-------------------------------------------------------------------------------
-- 3. Helpers
-------------------------------------------------------------------------------
create function private.s1_audit(p_actor uuid, p_action text, p_shelter_pet_id uuid, p_context jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor, 'shelter_pet.' || p_action, 'shelter_pet', p_shelter_pet_id, 'success', coalesce(p_context, '{}'::jsonb));
$$;

-- The shelter pet, locked, for an active member of its verified shelter.
create function private.s1_lock_for_staff(p_shelter_pet_id uuid) returns private.shelter_pets
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_sp private.shelter_pets;
begin
  select s.shelter_organization_id into v_org from private.shelter_pets s where s.id = p_shelter_pet_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  perform 1 from public.organizations o where o.id = v_org for share;
  select s.* into v_sp from private.shelter_pets s where s.id = p_shelter_pet_id for update;
  -- Membership could have ended while waiting for the locks.
  if not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if v_sp.custody_status <> 'in_care' then
    raise exception 'This pet is no longer in the shelter''s care' using errcode = '23514', hint = v_sp.custody_status;
  end if;
  return v_sp;
end $$;

-- Validates pet facts with CL-07's rules. Adopter and clinical fields are refused.
create function private.s1_parse_pet(p_pet jsonb)
returns table(source_animal_id text, pet_name text, species text, breed text, sex text,
              approximate_birth_date date, microchip_number text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_key text;
  v_allowed constant text[] := array['source_animal_id', 'pet_name', 'species', 'breed', 'sex',
                                     'approximate_birth_date', 'microchip_number'];
begin
  if p_pet is null or jsonb_typeof(p_pet) <> 'object' then
    raise exception 'The pet must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_pet) loop
    if not v_key = any(v_allowed) then
      raise exception 'Unknown field: %', v_key using errcode = '22023', hint = 'allowed: ' || array_to_string(v_allowed, ', ');
    end if;
  end loop;
  return query
  select p.source_animal_id, p.pet_name, p.species, p.breed, p.sex, p.approximate_birth_date, p.microchip_number
  from private.cl07_parse(p_pet || jsonb_build_object(
    'source_adoption_id', 'none', 'adopter_email', 'none@example.invalid', 'adopter_name', 'none',
    'adoption_date', current_date::text,
    'consent_basis', (select c.code from private.adoption_activation_consent_bases c where c.is_active limit 1))) p;
end $$;

-- [{"fact": ..., "reported_on": "YYYY-MM-DD"}]: a short fixed list, one date
-- each, no free text, so it cannot become a medical history.
create function private.s1_parse_health_facts(p_facts jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_allowed constant text[] := array['spayed_neutered', 'microchipped', 'rabies_vaccine', 'core_vaccines',
                                     'parasite_treatment', 'vet_exam'];
  v_item jsonb;
  v_on date;
  v_seen text[] := '{}';
  v_out jsonb := '[]'::jsonb;
begin
  if p_facts is null or p_facts = 'null'::jsonb then
    return v_out;
  end if;
  if jsonb_typeof(p_facts) <> 'array' then
    raise exception 'Health facts must be a JSON array' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_facts) loop
    if jsonb_typeof(v_item) <> 'object' or (v_item - 'fact' - 'reported_on') <> '{}'::jsonb
       or not coalesce(v_item ->> 'fact' = any(v_allowed), false) then
      raise exception 'Unknown health fact' using errcode = '22023', hint = 'allowed: ' || array_to_string(v_allowed, ', ');
    end if;
    if v_item ->> 'fact' = any(v_seen) then
      raise exception 'Each health fact is given once' using errcode = '22023';
    end if;
    if coalesce(v_item ->> 'reported_on', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Each health fact needs a date (YYYY-MM-DD)' using errcode = '22023';
    end if;
    begin
      v_on := (v_item ->> 'reported_on')::date;
    exception when others then
      raise exception 'Each health fact needs a date (YYYY-MM-DD)' using errcode = '22023';
    end;
    if v_on > current_date or v_on < date '1990-01-01' then
      raise exception 'A health fact date cannot be in the future' using errcode = '22023';
    end if;
    v_seen := v_seen || (v_item ->> 'fact');
    v_out := v_out || jsonb_build_array(jsonb_build_object('fact', v_item ->> 'fact', 'reported_on', v_on::text));
  end loop;
  return v_out;
end $$;

-- Copies the shelter's facts to the pet it holds and to an open invitation.
create function private.s1_sync(p_shelter_pet_id uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sp private.shelter_pets;
  v_source uuid := (select s.id from public.source_systems s where s.code = 'manual');
  v_ext text;
begin
  select s.* into v_sp from private.shelter_pets s where s.id = p_shelter_pet_id;
  if v_sp.custody_status is distinct from 'in_care' then
    return;
  end if;
  update private.adoption_activations a
  set pet_name = v_sp.pet_name, species = v_sp.species, breed = v_sp.breed, sex = v_sp.sex,
      approximate_birth_date = v_sp.approximate_birth_date, microchip_number = v_sp.microchip_number,
      source_animal_id = v_sp.source_animal_id, report_card = v_sp.report_card
  where a.shelter_pet_id = v_sp.id and a.status in ('staged', 'invited');
  update public.pets p
  set name = v_sp.pet_name, species = v_sp.species, breed = v_sp.breed, sex = v_sp.sex,
      approximate_birth_date = v_sp.approximate_birth_date,
      altered_status = v_sp.report_card ->> 'altered_status',
      weight_minor = round((v_sp.report_card ->> 'weight')::numeric * 10)::integer,
      weight_unit = v_sp.report_card ->> 'weight_unit'
  where p.id = v_sp.pet_id;

  delete from public.pet_identifiers i
  where i.pet_id = v_sp.pet_id and i.identifier_type = 'microchip'
    and i.identifier_value is distinct from v_sp.microchip_number;
  -- A microchip already on another pet stays there; acceptance resolves it.
  if v_sp.microchip_number is not null and not exists (
       select 1 from public.pet_identifiers i where i.identifier_type = 'microchip'
         and private.cl07_normalize_chip(i.identifier_value) = v_sp.microchip_number) then
    insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, verification_status, provenance_code, created_by)
    values (v_sp.pet_id, 'microchip', v_sp.microchip_number, 'unverified', 'shelter_entered', p_actor);
  end if;

  v_ext := private.cl07_external_id(v_sp.shelter_organization_id, v_sp.source_animal_id);
  delete from public.pet_external_identifiers e
  where e.pet_id = v_sp.pet_id and e.source_system_id = v_source and e.external_identifier is distinct from v_ext;
  if v_ext is not null then
    if exists (select 1 from public.pet_external_identifiers e
               where e.source_system_id = v_source and e.external_identifier = v_ext and e.pet_id <> v_sp.pet_id) then
      raise exception 'Another pet already has this animal id' using errcode = '23505', hint = 'animal_id_in_use';
    end if;
    insert into public.pet_external_identifiers(pet_id, source_system_id, external_identifier)
    values (v_sp.pet_id, v_source, v_ext)
    on conflict (source_system_id, external_identifier) do update set last_seen_at = now();
  end if;
end $$;

-- The pet, its custody record and its ShelterCARD, together.
create function private.s1_create(
  p_org uuid, p_actor uuid, p_request_id uuid, p_source_animal_id text, p_pet_name text, p_species text, p_breed text,
  p_sex text, p_birth date, p_chip text, p_report_card jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org public.organizations;
  v_pet uuid;
  v_id uuid;
begin
  select o.* into v_org from public.organizations o where o.id = p_org;
  insert into public.pets(created_by, name, species, breed, sex, approximate_birth_date, is_demo)
  values (p_actor, p_pet_name, p_species, p_breed, p_sex, p_birth, coalesce(v_org.is_demo, false))
  returning id into v_pet;
  insert into private.shelter_pets(shelter_organization_id, pet_id, request_id, created_by, pet_name, species, breed, sex,
    approximate_birth_date, microchip_number, source_animal_id, report_card, report_card_updated_at, is_demo)
  values (p_org, v_pet, p_request_id, p_actor, p_pet_name, p_species, p_breed, p_sex, p_birth, p_chip, p_source_animal_id,
    coalesce(p_report_card, '{}'::jsonb),
    case when coalesce(p_report_card, '{}'::jsonb) <> '{}'::jsonb then clock_timestamp() end, coalesce(v_org.is_demo, false))
  returning id into v_id;
  perform private.s1_sync(v_id, p_actor);
  insert into public.pawsport_certificates(pet_id, shelter_pet_id, certificate_code, shelter_organization_id, shelter_name, is_demo)
  values (v_pet, v_id, private.p1_new_certificate_code(), p_org,
          left(coalesce(nullif(btrim(v_org.public_name), ''), 'Unknown shelter'), 200), coalesce(v_org.is_demo, false));
  perform private.s1_audit(p_actor, 'added', v_id, jsonb_build_object('pet_id', v_pet, 'shelter_organization_id', p_org));
  return v_id;
end $$;

-- The custody record of an adoption already completed.
create function private.s1_record_completed(p_act private.adoption_activations, p_pet_id uuid, p_at timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into private.shelter_pets(shelter_organization_id, pet_id, created_by, custody_status, custody_started_at,
    custody_ended_at, pet_name, species, breed, sex, approximate_birth_date, microchip_number, source_animal_id,
    report_card, is_demo, created_at)
  values (p_act.shelter_organization_id, p_pet_id, p_act.created_by, 'adopted', p_act.created_at, p_at, p_act.pet_name,
    p_act.species, p_act.breed, p_act.sex, p_act.approximate_birth_date, p_act.microchip_number, p_act.source_animal_id,
    p_act.report_card, p_act.is_demo, p_act.created_at)
  returning id into v_id;
  update private.adoption_activations a set shelter_pet_id = v_id where a.id = p_act.id;
  return v_id;
end $$;

-- What the invitation shows. Null when no Guardian was named.
create function private.s1_invite_status(p_status text, p_expires_at timestamptz, p_delivery text) returns text
language sql stable set search_path = '' as $$
  select case
    when p_status is null then null
    when p_status = 'conflict' then 'needs_review'
    when p_status in ('expired', 'purged') or (p_status = 'invited' and p_expires_at <= now()) then 'expired'
    when p_status in ('accepted', 'declined', 'withdrawn') then p_status
    when p_status = 'staged' then 'not_sent'
    when p_delivery = 'pending' then 'sending'
    when p_delivery = 'sent' then 'sent'
    when p_delivery = 'failed' then 'email_failed'
    else 'code_issued' end
$$;

-- Contact data goes 90 days after adoption (CL-07); so does the shelter's copy
-- of the microchip.
create function private.s1_clear_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.shelter_pets s set microchip_number = null
  where s.id = new.shelter_pet_id and s.custody_status = 'adopted';
  return null;
end $$;
create trigger adoption_activations_s1_clear_contact after update of contact_cleared_at on private.adoption_activations
  for each row when (new.contact_cleared_at is not null and old.contact_cleared_at is null)
  execute function private.s1_clear_contact();

-------------------------------------------------------------------------------
-- 4. Shelter commands
-------------------------------------------------------------------------------
create function public.add_shelter_pet(
  p_shelter_organization_id uuid, p_pet jsonb, p_report_card jsonb default null, p_request_id uuid default null
) returns table(shelter_pet_id uuid, pet_id uuid, certificate_code text, pawsport_number text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_in record;
  v_card jsonb;
  v_id uuid;
  v_changed boolean := false;
begin
  if v_user is null or not private.cl07_is_shelter_member(p_shelter_organization_id, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  select * into v_in from private.s1_parse_pet(p_pet);
  v_card := private.cl07b_parse_report_card(p_report_card);
  -- Serializes entries for one shelter, so a double submit adds one pet.
  perform 1 from public.organizations o where o.id = p_shelter_organization_id for no key update;
  if not private.cl07_is_shelter_member(p_shelter_organization_id, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if p_request_id is not null then
    select s.id into v_id from private.shelter_pets s
    where s.shelter_organization_id = p_shelter_organization_id and s.request_id = p_request_id;
  end if;
  if v_id is null then
    v_id := private.s1_create(p_shelter_organization_id, v_user, p_request_id, v_in.source_animal_id, v_in.pet_name,
      v_in.species, v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number, v_card);
    v_changed := true;
  end if;
  return query
  select s.id, s.pet_id, c.certificate_code, n.pawsport_number, v_changed
  from private.shelter_pets s
  left join public.pawsport_certificates c on c.shelter_pet_id = s.id
  left join public.pawsport_numbers n on n.pet_id = s.pet_id
  where s.id = v_id;
end $$;

-- Changes only the fields sent; a null or blank clears an optional one.
create function public.update_shelter_pet(p_shelter_pet_id uuid, p_pet jsonb)
returns table(shelter_pet_id uuid, changed boolean, needs_recertify boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_in record;
  v_changed boolean;
begin
  if p_pet is null or jsonb_typeof(p_pet) <> 'object' then
    raise exception 'The pet must be a JSON object' using errcode = '22023';
  end if;
  select * into v_in from private.s1_parse_pet(jsonb_build_object('source_animal_id', v_sp.source_animal_id,
    'pet_name', v_sp.pet_name, 'species', v_sp.species, 'breed', v_sp.breed, 'sex', v_sp.sex,
    'approximate_birth_date', v_sp.approximate_birth_date, 'microchip_number', v_sp.microchip_number) || p_pet);
  v_changed := (v_sp.source_animal_id, v_sp.pet_name, v_sp.species, v_sp.breed, v_sp.sex, v_sp.approximate_birth_date, v_sp.microchip_number)
    is distinct from (v_in.source_animal_id, v_in.pet_name, v_in.species, v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number);
  if v_changed then
    update private.shelter_pets s
    set source_animal_id = v_in.source_animal_id, pet_name = v_in.pet_name, species = v_in.species, breed = v_in.breed,
        sex = v_in.sex, approximate_birth_date = v_in.approximate_birth_date, microchip_number = v_in.microchip_number,
        facts_revision = s.facts_revision + 1
    where s.id = v_sp.id;
    perform private.s1_sync(v_sp.id, auth.uid());
    perform private.s1_audit(auth.uid(), 'updated', v_sp.id,
      jsonb_build_object('fields', (select jsonb_agg(k order by k) from jsonb_object_keys(p_pet) k)));
  end if;
  return query select v_sp.id, v_changed,
    exists (select 1 from private.shelter_pet_certifications c where c.shelter_pet_id = v_sp.id)
    and not exists (select 1 from private.shelter_pet_certifications c
                    where c.shelter_pet_id = v_sp.id and c.facts_revision = v_sp.facts_revision + v_changed::integer);
end $$;

-- Saves the whole report card. It can be saved incomplete, as a draft, and
-- edited until the pet moves to its Guardian.
create function public.save_shelter_pet_report_card(p_shelter_pet_id uuid, p_report_card jsonb)
returns table(shelter_pet_id uuid, report_card jsonb, changed boolean, needs_recertify boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_card jsonb := private.cl07b_parse_report_card(p_report_card);
  v_changed boolean := v_sp.report_card is distinct from v_card;
begin
  if v_changed then
    update private.shelter_pets s
    set report_card = v_card, report_card_updated_at = clock_timestamp(), facts_revision = s.facts_revision + 1
    where s.id = v_sp.id;
    perform private.s1_sync(v_sp.id, auth.uid());
    perform private.s1_audit(auth.uid(), 'report_card_saved', v_sp.id,
      jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(v_card) k)));
  end if;
  return query select v_sp.id, v_card, v_changed,
    exists (select 1 from private.shelter_pet_certifications c where c.shelter_pet_id = v_sp.id)
    and not exists (select 1 from private.shelter_pet_certifications c
                    where c.shelter_pet_id = v_sp.id and c.facts_revision = v_sp.facts_revision + v_changed::integer);
end $$;

-- A staff member stands behind the facts as they are now. Every call is kept.
create function public.certify_shelter_pet(p_shelter_pet_id uuid, p_statement_version text, p_health_facts jsonb default '[]'::jsonb)
returns table(certification_id uuid, certified_at timestamptz, statement_version text, health_facts jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_health jsonb := private.s1_parse_health_facts(p_health_facts);
  v_cert private.shelter_pet_certifications;
begin
  if not exists (select 1 from private.shelter_certification_statements t
                 where t.version = p_statement_version and t.is_active) then
    raise exception 'Unknown certification statement' using errcode = '22023';
  end if;
  insert into private.shelter_pet_certifications(shelter_pet_id, certified_by, statement_version, facts_revision,
                                                 pet_facts, report_card, health_facts)
  values (v_sp.id, auth.uid(), p_statement_version, v_sp.facts_revision,
          jsonb_strip_nulls(jsonb_build_object('pet_name', v_sp.pet_name, 'species', v_sp.species, 'breed', v_sp.breed,
            'sex', v_sp.sex, 'approximate_birth_date', v_sp.approximate_birth_date)),
          v_sp.report_card, v_health)
  returning * into v_cert;
  perform private.s1_audit(auth.uid(), 'certified', v_sp.id,
    jsonb_build_object('certification_id', v_cert.id, 'statement_version', v_cert.statement_version));
  return query select v_cert.id, v_cert.certified_at, v_cert.statement_version, v_cert.health_facts;
end $$;

-- Adoptable needs the current facts certified. Taking it down always works.
create function public.set_shelter_pet_adoptable(p_shelter_pet_id uuid, p_adoptable boolean)
returns table(shelter_pet_id uuid, adoptable boolean, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
begin
  if p_adoptable is null then
    raise exception 'Choose adoptable or not' using errcode = '22023';
  end if;
  if (v_sp.adoptable_at is not null) = p_adoptable then
    return query select v_sp.id, p_adoptable, false;
    return;
  end if;
  if p_adoptable and not exists (select 1 from private.shelter_pet_certifications c
                                 where c.shelter_pet_id = v_sp.id and c.facts_revision = v_sp.facts_revision) then
    raise exception 'Certify the pet''s current details first' using errcode = '23514', hint = 'certify_first';
  end if;
  update private.shelter_pets s
  set adoptable_at = case when p_adoptable then clock_timestamp() end,
      adoptable_by = case when p_adoptable then auth.uid() end
  where s.id = v_sp.id;
  perform private.s1_audit(auth.uid(), case when p_adoptable then 'adoptable' else 'not_adoptable' end, v_sp.id);
  return query select v_sp.id, p_adoptable, true;
end $$;

-- Names the adopter. Nothing is sent: send_adoption_activation or
-- issue_adoption_signup_code is the next step.
create function public.name_shelter_pet_guardian(p_shelter_pet_id uuid, p_guardian jsonb)
returns table(activation_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_allowed constant text[] := array['adopter_name', 'adopter_email', 'adoption_date', 'consent_basis', 'source_adoption_id'];
  v_key text;
  v_in record;
  v_act private.adoption_activations;
  v_id uuid;
begin
  if p_guardian is null or jsonb_typeof(p_guardian) <> 'object' then
    raise exception 'The Guardian must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_guardian) loop
    if not v_key = any(v_allowed) then
      raise exception 'Unknown field: %', v_key using errcode = '22023', hint = 'allowed: ' || array_to_string(v_allowed, ', ');
    end if;
  end loop;
  select * into v_in from private.cl07_parse(
    jsonb_build_object('source_adoption_id', 'SP-' || gen_random_uuid())
    || p_guardian
    || jsonb_build_object('source_animal_id', v_sp.source_animal_id, 'pet_name', v_sp.pet_name, 'species', v_sp.species,
         'breed', v_sp.breed, 'sex', v_sp.sex, 'approximate_birth_date', v_sp.approximate_birth_date,
         'microchip_number', v_sp.microchip_number));

  select a.* into v_act from private.adoption_activations a
  where a.shelter_pet_id = v_sp.id and a.status in ('staged', 'invited', 'conflict') for update;
  if v_act.status = 'invited' and v_act.expires_at <= clock_timestamp() then
    perform private.cl07_expire(v_act.id);
  elsif v_act.id is not null then
    if v_act.status = 'staged' and v_act.adopter_email = v_in.adopter_email and v_act.adopter_name = v_in.adopter_name
       and v_act.adoption_date = v_in.adoption_date and v_act.consent_basis = v_in.consent_basis then
      return query select v_act.id, v_act.status, false;
      return;
    end if;
    raise exception 'A Guardian is already named for this pet' using errcode = '23514', hint = 'guardian_already_named';
  end if;

  insert into private.adoption_activations(shelter_organization_id, created_by, source_system_id, source_animal_id,
    source_adoption_id, adopter_email, adopter_name, pet_name, species, breed, sex, approximate_birth_date,
    microchip_number, adoption_date, consent_basis, report_card, shelter_pet_id, is_demo)
  values (v_sp.shelter_organization_id, auth.uid(), (select s.id from public.source_systems s where s.code = 'manual'),
    v_in.source_animal_id, v_in.source_adoption_id, v_in.adopter_email, v_in.adopter_name, v_in.pet_name, v_in.species,
    v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number, v_in.adoption_date, v_in.consent_basis,
    v_sp.report_card, v_sp.id, v_sp.is_demo)
  returning id into v_id;
  perform private.cl07_audit(auth.uid(), 'adoption_activation.recorded', v_id, 'success',
    jsonb_build_object('shelter_organization_id', v_sp.shelter_organization_id, 'shelter_pet_id', v_sp.id, 'status', 'staged'));
  return query select v_id, 'staged'::text, true;
end $$;

-- A wrong address: every link and code already issued stops working, and the
-- invitation goes back to not sent. At most five corrections per adoption, so
-- this cannot be used to mail many people.
create function public.correct_adoption_adopter(p_activation_id uuid, p_adopter_email text, p_adopter_name text default null)
returns table(activation_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_email text := lower(btrim(p_adopter_email));
  v_name text := nullif(btrim(p_adopter_name), '');
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'A valid adopter email is required' using errcode = '22023';
  end if;
  if char_length(v_name) > 200 then
    raise exception 'The adopter''s name is too long' using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = v_org for share;
  select a.* into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'The adopter can no longer be changed (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;
  if v_act.adopter_email = v_email then
    -- Same address: at most the name changes, and issued links keep working.
    update private.adoption_activations a set adopter_name = v_name
    where a.id = v_act.id and v_name is not null and a.adopter_name is distinct from v_name;
    return query select v_act.id, v_act.status, found;
    return;
  end if;
  if v_act.email_corrections >= 5 then
    raise exception 'This adoption''s email was corrected too many times. Withdraw it and name the Guardian again'
      using errcode = '23514', hint = 'too_many_corrections';
  end if;
  perform private.cl07_close_tokens(v_act.id);
  -- A mailer still holding a lease gets stale_lease; its token is revoked above.
  delete from private.adoption_activation_deliveries d where d.activation_id = v_act.id;
  update private.adoption_activations a
  set adopter_email = v_email, adopter_name = coalesce(v_name, a.adopter_name), status = 'staged',
      token_id = null, invited_at = null, reminder_sent_at = null, expires_at = null,
      signup_code = null, signup_code_token_id = null, signup_code_issued_at = null, signup_code_issued_by = null,
      email_corrections = a.email_corrections + 1
  where a.id = v_act.id;
  perform private.cl07_audit(v_user, 'adoption_activation.adopter_corrected', v_act.id, 'success',
                             jsonb_build_object('from_status', v_act.status));
  return query select v_act.id, 'staged'::text, true;
end $$;

-- The pet leaves the shelter's list without an adoption. Its card stops standing.
create function public.withdraw_shelter_pet(p_shelter_pet_id uuid, p_reason text)
returns table(shelter_pet_id uuid, pet_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_reason text := left(btrim(p_reason), 1000);
  v_open uuid;
begin
  if coalesce(v_reason, '') = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  select a.id into v_open from private.adoption_activations a
  where a.shelter_pet_id = v_sp.id and a.status in ('staged', 'invited', 'conflict') for update;
  if v_open is not null then
    perform public.withdraw_adoption_activation(v_open, v_reason);
  end if;
  update private.shelter_pets s
  set custody_status = 'withdrawn', custody_ended_at = clock_timestamp(), withdrawn_by = auth.uid(),
      withdraw_reason = v_reason, adoptable_at = null, adoptable_by = null
  where s.id = v_sp.id;
  update public.pets p
  set record_status = 'withdrawn', record_status_changed_at = clock_timestamp(), status_revision = p.status_revision + 1
  where p.id = v_sp.pet_id;
  -- The animal id can be used again.
  delete from public.pet_external_identifiers e where e.pet_id = v_sp.pet_id;
  delete from public.pet_identifiers i where i.pet_id = v_sp.pet_id and i.identifier_type = 'microchip';
  perform private.s1_audit(auth.uid(), 'withdrawn', v_sp.id);
  return query select v_sp.id, 'withdrawn'::text;
end $$;

-------------------------------------------------------------------------------
-- 5. The list: one shelter's (its members), or every shelter's (administrators)
-------------------------------------------------------------------------------
-- pet_status: draft | adoptable | waiting_for_guardian | adopted | withdrawn.
-- invite_status: not_sent | code_issued | sending | sent | email_failed |
--   declined | expired | needs_review | accepted | withdrawn, of the latest
--   Guardian named; null when none was.
-- Once a pet is adopted, the adopter's name and email are null for the shelter;
-- only administrators see them. The can_* flags are true only for staff.
create function public.list_shelter_pets(
  p_shelter_organization_id uuid default null, p_pet_status text default null, p_invite_status text default null,
  p_search text default null, p_limit integer default 50, p_offset integer default 0
) returns table(
  shelter_pet_id uuid, pet_id uuid, shelter_organization_id uuid, shelter_name text,
  pet_status text, invite_status text,
  pet_name text, species text, breed text, sex text, approximate_birth_date date, microchip_number text, source_animal_id text,
  report_card jsonb, report_card_updated_at timestamptz,
  certified_at timestamptz, certified_by_name text, statement_version text, health_facts jsonb, needs_recertify boolean,
  certificate_code text, certificate_stands boolean, pawsport_number text,
  activation_id uuid, adopter_name text, adopter_email text, adoption_date date,
  signup_code text, invited_at timestamptz, reminder_sent_at timestamptz, expires_at timestamptz, adopted_at timestamptz,
  can_edit boolean, can_set_adoptable boolean, can_name_guardian boolean, can_send boolean, can_remind boolean,
  can_issue_code boolean, can_correct_email boolean, can_withdraw_invite boolean, can_withdraw_pet boolean,
  created_at timestamptz, updated_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := coalesce(private.is_platform_admin(), false);
  v_member boolean := coalesce(private.cl07_is_shelter_member(p_shelter_organization_id, auth.uid()), false);
  v_search text := nullif(lower(btrim(p_search)), '');
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not v_admin and not v_member then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if p_pet_status is not null
     and p_pet_status not in ('draft', 'adoptable', 'waiting_for_guardian', 'adopted', 'withdrawn') then
    raise exception 'Unknown pet status' using errcode = '22023';
  end if;
  if p_invite_status is not null and p_invite_status not in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed',
       'declined', 'expired', 'needs_review', 'accepted', 'withdrawn') then
    raise exception 'Unknown invite status' using errcode = '22023';
  end if;
  return query
  with base as (
    select s as sp, o.public_name as org_name, a as act, i.status as inv, r.id as rem,
           private.s1_invite_status(a.status, a.expires_at, i.status) as invite,
           case when v_admin or a.status is distinct from 'accepted' then a.adopter_name end as who,
           case when v_admin or a.status is distinct from 'accepted' then a.adopter_email end as mail
    from private.shelter_pets s
    join public.organizations o on o.id = s.shelter_organization_id
    left join lateral (select x.* from private.adoption_activations x
                       where x.shelter_pet_id = s.id order by x.created_at desc, x.id limit 1) a on true
    left join private.adoption_activation_deliveries i on i.activation_id = a.id and i.delivery_kind = 'invitation'
    left join private.adoption_activation_deliveries r on r.activation_id = a.id and r.delivery_kind = 'reminder'
    where p_shelter_organization_id is null or s.shelter_organization_id = p_shelter_organization_id
  ), staged as (
    select b.*, case
        when (b.sp).custody_status <> 'in_care' then (b.sp).custody_status
        when b.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed', 'needs_review') then 'waiting_for_guardian'
        when (b.sp).adoptable_at is not null then 'adoptable'
        else 'draft' end as stage
    from base b
  ), page as (
    select t.*, count(*) over () as n
    from staged t
    where (p_pet_status is null or t.stage = p_pet_status)
      and (p_invite_status is null or t.invite = p_invite_status)
      and (v_search is null or strpos(lower(concat_ws(' ', (t.sp).pet_name, (t.sp).source_animal_id, (t.sp).microchip_number,
             t.org_name, t.who, t.mail)), v_search) > 0)
    order by (t.sp).created_at desc, (t.sp).id
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
  )
  select (g.sp).id, (g.sp).pet_id, (g.sp).shelter_organization_id, g.org_name, g.stage, g.invite,
    (g.sp).pet_name, (g.sp).species, (g.sp).breed, (g.sp).sex, (g.sp).approximate_birth_date, (g.sp).microchip_number,
    (g.sp).source_animal_id, (g.sp).report_card, (g.sp).report_card_updated_at,
    c.certified_at, nullif(btrim(f.full_name), ''), c.statement_version, c.health_facts,
    coalesce(c.facts_revision <> (g.sp).facts_revision, false),
    k.certificate_code, private.s1_certificate_stands(k), n.pawsport_number,
    (g.act).id, g.who, g.mail, (g.act).adoption_date,
    case when g.invite in ('code_issued', 'sending', 'sent', 'email_failed') and t.used_at is null and t.revoked_at is null
              and t.expires_at > now() then (g.act).signup_code end,
    (g.act).invited_at, (g.act).reminder_sent_at, (g.act).expires_at, (g.act).accepted_at,
    v_member and (g.sp).custody_status = 'in_care',
    v_member and (g.sp).custody_status = 'in_care' and coalesce(c.facts_revision = (g.sp).facts_revision, false),
    v_member and g.stage in ('draft', 'adoptable'),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'email_failed'), false),
    v_member and coalesce(g.invite = 'sent' and g.rem is null, false),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed'), false),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed'), false),
    v_member and g.stage = 'waiting_for_guardian',
    v_member and (g.sp).custody_status = 'in_care',
    (g.sp).created_at, (g.sp).updated_at, g.n
  from page g
  left join lateral (select x.* from private.shelter_pet_certifications x
                     where x.shelter_pet_id = (g.sp).id order by x.certified_at desc, x.id limit 1) c on true
  left join public.profiles f on f.id = c.certified_by
  left join lateral (select x.* from public.pawsport_certificates x
                     where x.shelter_pet_id = (g.sp).id
                        or (x.adoption_record_id = (g.act).adoption_record_id)
                     order by private.s1_certificate_stands(x) desc, x.issued_at desc limit 1) k on true
  left join public.pawsport_numbers n on n.pet_id = (g.sp).pet_id
  left join private.secure_tokens t on t.id = (g.act).signup_code_token_id
  order by (g.sp).created_at desc, (g.sp).id;
end $$;

-------------------------------------------------------------------------------
-- 6. CL-07 and CL-07b, now on shelter pets
-------------------------------------------------------------------------------
-- As CL-07; it also creates the shelter pet and its card, or uses the one
-- already on the shelter's list for the same animal id.
create or replace function public.record_adoption_activation(p_shelter_organization_id uuid, p_activation jsonb)
returns table(activation_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_in record;
  v_source uuid;
  v_is_demo boolean;
  v_cur private.adoption_activations;
  v_id uuid;
  v_ext text;
  v_status text;
  v_differs boolean;
  v_sp uuid;
  v_ext_pet uuid;
begin
  if v_user is null or not private.cl07_is_shelter_member(p_shelter_organization_id, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  select * into v_in from private.cl07_parse(p_activation);
  select s.id into v_source from public.source_systems s where s.code = 'manual';
  select o.is_demo into v_is_demo from public.organizations o where o.id = p_shelter_organization_id for share;
  -- Membership could have ended while waiting for the organization lock.
  if not private.cl07_is_shelter_member(p_shelter_organization_id, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  v_ext := private.cl07_external_id(p_shelter_organization_id, v_in.source_animal_id);

  insert into private.adoption_activations(shelter_organization_id, created_by, source_system_id, source_animal_id,
    source_adoption_id, adopter_email, adopter_name, pet_name, species, breed, sex, approximate_birth_date,
    microchip_number, adoption_date, consent_basis, is_demo)
  values (p_shelter_organization_id, v_user, v_source, v_in.source_animal_id, v_in.source_adoption_id,
    v_in.adopter_email, v_in.adopter_name, v_in.pet_name, v_in.species, v_in.breed, v_in.sex,
    v_in.approximate_birth_date, v_in.microchip_number, v_in.adoption_date, v_in.consent_basis, coalesce(v_is_demo, false))
  on conflict on constraint adoption_activations_key do nothing
  returning id into v_id;

  if v_id is not null then
    v_status := 'staged';
    select e.pet_id into v_ext_pet from public.pet_external_identifiers e
    where e.source_system_id = v_source and e.external_identifier = v_ext;
    -- The animal may already be on this shelter's list, with no Guardian named.
    select s.id into v_sp from private.shelter_pets s
    where s.pet_id = v_ext_pet and s.shelter_organization_id = p_shelter_organization_id and s.custody_status = 'in_care'
      and not exists (select 1 from private.adoption_activations a
                      where a.shelter_pet_id = s.id and a.status in ('staged', 'invited', 'conflict'))
    for update;
    if v_ext_pet is not null and v_sp is null then
      update private.adoption_activations a
      set status = 'conflict', conflict_reason = 'existing_external_id', conflict_at = clock_timestamp()
      where a.id = v_id;
      v_status := 'conflict';
    elsif v_sp is not null then
      update private.shelter_pets s
      set pet_name = v_in.pet_name, species = v_in.species, breed = v_in.breed, sex = v_in.sex,
          approximate_birth_date = v_in.approximate_birth_date, microchip_number = v_in.microchip_number,
          facts_revision = s.facts_revision + 1
      where s.id = v_sp
        and (s.pet_name, s.species, s.breed, s.sex, s.approximate_birth_date, s.microchip_number)
          is distinct from (v_in.pet_name, v_in.species, v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number);
      update private.adoption_activations a set shelter_pet_id = v_sp where a.id = v_id;
      perform private.s1_sync(v_sp, v_user);
    else
      v_sp := private.s1_create(p_shelter_organization_id, v_user, null, v_in.source_animal_id, v_in.pet_name, v_in.species,
        v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number, null);
      update private.adoption_activations a set shelter_pet_id = v_sp where a.id = v_id;
    end if;
    perform private.cl07_audit(v_user, 'adoption_activation.recorded', v_id, 'success',
                               jsonb_build_object('shelter_organization_id', p_shelter_organization_id, 'status', v_status));
    return query select v_id, v_status, true;
    return;
  end if;

  -- Shelter pet before activation (lock order).
  perform 1 from private.shelter_pets s
  where s.id = (select a.shelter_pet_id from private.adoption_activations a
                where a.shelter_organization_id = p_shelter_organization_id and a.source_system_id = v_source
                  and a.source_adoption_id = v_in.source_adoption_id) for update;
  select * into v_cur from private.adoption_activations a
  where a.shelter_organization_id = p_shelter_organization_id and a.source_system_id = v_source
    and a.source_adoption_id = v_in.source_adoption_id
  for update;
  v_differs := (v_cur.source_animal_id, v_cur.adopter_email, v_cur.adopter_name, v_cur.pet_name, v_cur.species,
                v_cur.breed, v_cur.sex, v_cur.approximate_birth_date, v_cur.microchip_number, v_cur.adoption_date,
                v_cur.consent_basis)
     is distinct from (v_in.source_animal_id, v_in.adopter_email, v_in.adopter_name, v_in.pet_name, v_in.species,
                v_in.breed, v_in.sex, v_in.approximate_birth_date, v_in.microchip_number, v_in.adoption_date,
                v_in.consent_basis);
  if v_cur.status <> 'staged' or not v_differs then
    return query select v_cur.id, v_cur.status, false;
    return;
  end if;

  update private.adoption_activations a
  set source_animal_id = v_in.source_animal_id, adopter_email = v_in.adopter_email, adopter_name = v_in.adopter_name,
      pet_name = v_in.pet_name, species = v_in.species, breed = v_in.breed, sex = v_in.sex,
      approximate_birth_date = v_in.approximate_birth_date, microchip_number = v_in.microchip_number,
      adoption_date = v_in.adoption_date, consent_basis = v_in.consent_basis
  where a.id = v_cur.id;
  v_status := 'staged';
  if v_ext is not null and exists (select 1 from public.pet_external_identifiers e
                                   where e.source_system_id = v_source and e.external_identifier = v_ext
                                     and e.pet_id is distinct from (select s.pet_id from private.shelter_pets s
                                                                    where s.id = v_cur.shelter_pet_id)) then
    update private.adoption_activations a
    set status = 'conflict', conflict_reason = 'existing_external_id', conflict_at = clock_timestamp()
    where a.id = v_cur.id;
    v_status := 'conflict';
  elsif v_cur.shelter_pet_id is not null then
    update private.shelter_pets s
    set source_animal_id = v_in.source_animal_id, pet_name = v_in.pet_name, species = v_in.species, breed = v_in.breed,
        sex = v_in.sex, approximate_birth_date = v_in.approximate_birth_date, microchip_number = v_in.microchip_number,
        facts_revision = s.facts_revision + 1
    where s.id = v_cur.shelter_pet_id
      and (s.source_animal_id, s.pet_name, s.species, s.breed, s.sex, s.approximate_birth_date, s.microchip_number)
        is distinct from (v_in.source_animal_id, v_in.pet_name, v_in.species, v_in.breed, v_in.sex,
                          v_in.approximate_birth_date, v_in.microchip_number);
    perform private.s1_sync(v_cur.shelter_pet_id, v_user);
  end if;
  perform private.cl07_audit(v_user, 'adoption_activation.updated', v_cur.id, 'success',
                             jsonb_build_object('status', v_status));
  return query select v_cur.id, v_status, true;
end $$;

-- As CL-07b; the shelter pet's report card is the same card.
create or replace function public.set_adoption_report_card(p_activation_id uuid, p_report_card jsonb)
returns table(activation_id uuid, report_card jsonb, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_card jsonb;
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  v_card := private.cl07b_parse_report_card(p_report_card);
  perform 1 from private.shelter_pets s
  where s.id = (select a.shelter_pet_id from private.adoption_activations a where a.id = p_activation_id) for update;
  select * into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'This adoption can no longer be changed (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;
  if v_act.report_card = v_card then
    return query select v_act.id, v_act.report_card, false;
    return;
  end if;
  update private.adoption_activations a set report_card = v_card where a.id = v_act.id;
  update private.shelter_pets s
  set report_card = v_card, report_card_updated_at = clock_timestamp(), facts_revision = s.facts_revision + 1
  where s.id = v_act.shelter_pet_id and s.report_card is distinct from v_card;
  perform private.s1_sync(v_act.shelter_pet_id, v_user);
  perform private.cl07_audit(v_user, 'adoption_activation.report_card_set', v_act.id, 'success',
                             jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
                                                           from jsonb_object_keys(v_card) k)));
  return query select v_act.id, v_card, true;
end $$;

-- As CL-07b, but issuing a code no longer sets invited_at. That column means
-- the invitation email was delivered; signup_code_issued_at records the code.
create or replace function public.issue_adoption_signup_code(p_activation_id uuid)
returns table(activation_id uuid, signup_code text, expires_at timestamptz, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_code text;
  v_expires timestamptz;
  v_token uuid;
  v_try integer := 0;
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  perform 1 from public.organizations o where o.id = v_org for share;
  select * into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;

  if v_act.status = 'invited' and v_act.expires_at is not null and v_act.expires_at <= clock_timestamp() then
    -- Return instead of raising, so the expiry persists (as CL-07's send does).
    perform private.cl07_expire(v_act.id);
    return query select v_act.id, null::text, v_act.expires_at, 'expired'::text;
    return;
  end if;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'A sign-up code cannot be issued (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;

  -- Revoke the previous code's token, if any.
  if v_act.signup_code_token_id is not null then
    update private.secure_tokens t set revoked_at = clock_timestamp()
    where t.id = v_act.signup_code_token_id and t.used_at is null and t.revoked_at is null;
  end if;

  v_expires := coalesce(v_act.expires_at, clock_timestamp() + private.cl07_invitation_ttl());
  loop
    v_try := v_try + 1;
    v_code := private.cl07b_new_code();
    exit when not exists (select 1 from private.adoption_activations a where a.signup_code = v_code)
          and not exists (select 1 from private.secure_tokens t
                          where t.token_digest = private.cl07_token_digest(private.cl07b_token_for(v_code)));
    if v_try >= 5 then
      raise exception 'Could not issue a unique code; try again' using errcode = '40001';
    end if;
  end loop;

  insert into private.secure_tokens(purpose, token_digest, target_type, target_id, expires_at, created_by)
  values ('adoption_activation', private.cl07_token_digest(private.cl07b_token_for(v_code)),
          'adoption_activation', v_act.id, v_expires, v_user)
  returning id into v_token;

  update private.adoption_activations a
  set status = 'invited',
      expires_at = v_expires,
      signup_code = v_code,
      signup_code_token_id = v_token,
      signup_code_issued_at = clock_timestamp(),
      signup_code_issued_by = v_user
  where a.id = v_act.id;

  perform private.cl07_audit(v_user, 'adoption_activation.signup_code_issued', v_act.id, 'success',
                             jsonb_build_object('reissued', v_act.signup_code is not null));
  return query select v_act.id, v_code, v_expires, 'invited'::text;
end $$;

-- As CL-07, except for the expiry of an invitation.
create or replace function public.claim_adoption_activation_deliveries(
  p_limit integer default 25,
  p_lease_seconds integer default 300
)
returns table(delivery_id uuid, lease_token uuid, delivery_kind text, activation_id uuid,
              adopter_email text, adopter_name text, shelter_name text, pet_name text, species text,
              adoption_date date, invitation_token text, token_expires_at timestamptz, attempt_count integer, is_demo boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_row record;
  v_raw text;
  v_token uuid;
  v_lease uuid;
  v_expires timestamptz;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_lease_for interval := make_interval(secs => least(greatest(coalesce(p_lease_seconds, 300), 60), 3600));
begin

  for v_row in
    select d.id as delivery_id, d.delivery_kind, d.attempt_count, a.id as activation_id, a.adopter_email,
           a.adopter_name, o.public_name, a.pet_name, a.species, a.adoption_date, a.expires_at as act_expires,
           a.is_demo
    from private.adoption_activation_deliveries d
    join private.adoption_activations a on a.id = d.activation_id
    join public.organizations o on o.id = a.shelter_organization_id
    where d.status = 'pending'
      and (d.lease_expires_at is null or d.lease_expires_at <= now())
      and a.status = 'invited'
      and (a.expires_at is null or a.expires_at > now())
      and (d.delivery_kind = 'invitation'
           or exists (select 1 from private.adoption_activation_deliveries i
                      where i.activation_id = a.id and i.delivery_kind = 'invitation' and i.status = 'sent'))
      and o.status = 'active'
    order by d.created_at, d.id
    limit v_limit
    for update of d skip locked
  loop
    v_raw := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    -- An invitation runs its full window from delivery, also when a sign-up
    -- code started an earlier one.
    v_expires := case when v_row.delivery_kind = 'reminder' then coalesce(v_row.act_expires, clock_timestamp() + private.cl07_invitation_ttl())
                      else clock_timestamp() + private.cl07_invitation_ttl() end;
    v_lease := gen_random_uuid();
    insert into private.secure_tokens(purpose, token_digest, target_type, target_id, expires_at)
    values ('adoption_activation', private.cl07_token_digest(v_raw), 'adoption_activation', v_row.activation_id, v_expires)
    returning id into v_token;
    update private.adoption_activation_deliveries d
    set lease_token = v_lease, lease_expires_at = now() + v_lease_for,
        attempt_count = d.attempt_count + 1, last_attempt_at = now(), last_error_code = null, token_id = v_token
    where d.id = v_row.delivery_id;
    update private.adoption_activations a set token_id = v_token where a.id = v_row.activation_id;

    delivery_id := v_row.delivery_id; lease_token := v_lease; delivery_kind := v_row.delivery_kind;
    activation_id := v_row.activation_id; adopter_email := v_row.adopter_email; adopter_name := v_row.adopter_name;
    shelter_name := v_row.public_name; pet_name := v_row.pet_name; species := v_row.species;
    adoption_date := v_row.adoption_date; invitation_token := v_raw; token_expires_at := v_expires;
    attempt_count := v_row.attempt_count + 1; is_demo := v_row.is_demo;
    return next;
  end loop;
end $$;

create or replace function public.complete_adoption_activation_delivery(
  p_delivery_id uuid,
  p_lease_token uuid,
  p_delivered boolean,
  p_error_code text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_d private.adoption_activation_deliveries;
  v_delivered boolean := coalesce(p_delivered, false);
  v_error text := case
    when coalesce(p_delivered, false) then null
    when p_error_code ~ '^[a-z0-9_]{1,40}$' then p_error_code
    else 'transport_failed'
  end;
  v_outcome text;
begin
  if p_delivery_id is null or p_lease_token is null then
    raise exception 'Delivery and lease are required' using errcode = '22023';
  end if;
  select d.* into v_d from private.adoption_activation_deliveries d where d.id = p_delivery_id for update;
  if v_d.id is null or v_d.lease_token is distinct from p_lease_token then
    return 'stale_lease';
  end if;
  if v_d.status <> 'pending' then
    -- Withdrawn, accepted, declined or expired while the mailer held the lease.
    update private.adoption_activation_deliveries d set lease_token = null where d.id = v_d.id;
    if not v_delivered then
      update private.secure_tokens t set revoked_at = clock_timestamp()
      where t.id = v_d.token_id and t.used_at is null and t.revoked_at is null;
    end if;
    return 'state_changed';
  end if;

  if v_delivered then
    update private.adoption_activation_deliveries d
    set status = 'sent', sent_at = now(), lease_token = null, lease_expires_at = null, last_error_code = null
    where d.id = v_d.id;
    if v_d.delivery_kind = 'invitation' then
      update private.adoption_activations a
      set invited_at = coalesce(a.invited_at, now()),
          expires_at = greatest(a.expires_at, (select t.expires_at from private.secure_tokens t where t.id = v_d.token_id))
      where a.id = v_d.activation_id;
      -- A sign-up code already handed over lasts as long as the invitation.
      update private.secure_tokens t set expires_at = a.expires_at
      from private.adoption_activations a
      where a.id = v_d.activation_id and t.id = a.signup_code_token_id and t.used_at is null and t.revoked_at is null
        and t.expires_at < a.expires_at;
    else
      update private.adoption_activations a set reminder_sent_at = coalesce(a.reminder_sent_at, now())
      where a.id = v_d.activation_id;
    end if;
    v_outcome := 'sent';
  else
    -- The link never reached anyone: retire it.
    update private.secure_tokens t set revoked_at = clock_timestamp()
    where t.id = v_d.token_id and t.used_at is null and t.revoked_at is null;
    v_outcome := case when v_d.attempt_count >= private.cl07_max_delivery_attempts() then 'delivery_failed'
                      else 'retry_scheduled' end;
    update private.adoption_activation_deliveries d
    set status = case when v_outcome = 'delivery_failed' then 'failed' else 'pending' end,
        lease_token = null, lease_expires_at = now(), last_error_code = v_error
    where d.id = v_d.id;
  end if;
  perform private.cl07_audit(null, 'adoption_activation.' || v_d.delivery_kind || '_delivery', v_d.activation_id,
    case when v_delivered then 'success' else 'failure' end,
    jsonb_strip_nulls(jsonb_build_object('outcome', v_outcome, 'error_code', v_error, 'attempt', v_d.attempt_count)));
  return v_outcome;
end $$;

-- As CL-07, except: a null organization lists every shelter's adoptions
-- (administrators; use p_status 'conflict' for the review queue), an adoption
-- with only a sign-up code can still be emailed, and once a pet is adopted the
-- adopter's name and email are returned to administrators only.
create or replace function public.list_adoption_activations(p_shelter_organization_id uuid, p_status text default null)
returns table(activation_id uuid, shelter_organization_id uuid, status text, conflict_reason text,
              source_adoption_id text, source_animal_id text, adopter_name text, adopter_email text,
              pet_name text, species text, breed text, sex text, microchip_number text, adoption_date date,
              invitation_delivery text, reminder_delivery text, invited_at timestamptz, reminder_sent_at timestamptz,
              expires_at timestamptz, accepted_at timestamptz, resulting_pet_id uuid,
              can_send boolean, can_remind boolean, can_withdraw boolean, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := private.is_platform_admin();
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is null and not v_admin then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is not null and not v_admin
     and not private.cl07_is_shelter_member(p_shelter_organization_id, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('staged', 'invited', 'accepted', 'declined', 'expired', 'withdrawn', 'conflict', 'purged') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  return query
  select a.id, a.shelter_organization_id,
         case when a.status = 'invited' and a.expires_at <= now() then 'expired' else a.status end,
         a.conflict_reason, a.source_adoption_id, a.source_animal_id,
         case when v_admin or a.status <> 'accepted' then a.adopter_name end,
         case when v_admin or a.status <> 'accepted' then a.adopter_email end,
         a.pet_name, a.species, a.breed, a.sex, a.microchip_number, a.adoption_date,
         i.status, r.status, a.invited_at, a.reminder_sent_at, a.expires_at, a.accepted_at, a.resulting_pet_id,
         coalesce(a.status = 'staged' or (a.status = 'invited' and coalesce(a.expires_at > now(), true)
                                         and (i.id is null or i.status = 'failed')), false),
         coalesce(a.status = 'invited' and i.status = 'sent' and r.id is null and a.expires_at > now(), false),
         a.status in ('staged', 'invited', 'conflict'),
         a.created_at, a.updated_at
  from private.adoption_activations a
  left join private.adoption_activation_deliveries i on i.activation_id = a.id and i.delivery_kind = 'invitation'
  left join private.adoption_activation_deliveries r on r.activation_id = a.id and r.delivery_kind = 'reminder'
  where (p_shelter_organization_id is null or a.shelter_organization_id = p_shelter_organization_id)
    and (p_status is null or a.status = p_status)
  order by a.created_at desc, a.id;
end $$;

-- As CL-07b, with the same rule for the adopter's name and email.
create or replace function public.list_adopted_out_pets(p_shelter_organization_id uuid)
returns table(activation_id uuid, status text, source_adoption_id text, source_animal_id text,
              adopter_name text, adopter_email text, pet_name text, species text, breed text, sex text,
              approximate_birth_date date, microchip_number text, adoption_date date, report_card jsonb,
              signup_code text, signup_code_issued_at timestamptz, expires_at timestamptz,
              accepted_at timestamptz, conflict_reason text,
              can_issue_code boolean, can_edit boolean, can_withdraw boolean,
              created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := coalesce(private.is_platform_admin(), false);
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is null
     or (not v_admin and not private.cl07_is_shelter_member(p_shelter_organization_id, v_user)) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  return query
  select a.id,
         case when a.status = 'invited' and a.expires_at <= now() then 'expired' else a.status end,
         a.source_adoption_id, a.source_animal_id,
         case when v_admin or a.status <> 'accepted' then a.adopter_name end,
         case when v_admin or a.status <> 'accepted' then a.adopter_email end,
         a.pet_name, a.species, a.breed, a.sex, a.approximate_birth_date, a.microchip_number, a.adoption_date,
         a.report_card,
         -- Show the code only while it can still be used.
         case when a.status = 'invited' and a.expires_at > now() and t.id is not null
                   and t.used_at is null and t.revoked_at is null and t.expires_at > now() then a.signup_code end,
         a.signup_code_issued_at, a.expires_at, a.accepted_at, a.conflict_reason,
         (a.status = 'staged' or (a.status = 'invited' and a.expires_at > now())),
         (a.status = 'staged' or (a.status = 'invited' and a.expires_at > now())),
         a.status in ('staged', 'invited', 'conflict'),
         a.created_at, a.updated_at
  from private.adoption_activations a
  left join private.secure_tokens t on t.id = a.signup_code_token_id
  where a.shelter_organization_id = p_shelter_organization_id
  order by a.adoption_date desc, a.created_at desc, a.id;
end $$;

-- As CL-07, but no pet is created here: the shelter's pet moves to the Guardian
-- with its card. result: accepted | already_accepted | conflict | expired |
-- unavailable.
create or replace function public.accept_adoption_activation(p_token text, p_link_existing_pet_id uuid default null)
returns table(result text, activation_id uuid, pet_id uuid, guardianship_id uuid, adoption_record_id uuid,
              conflict_reason text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_tok private.secure_tokens;
  v_act private.adoption_activations;
  v_org public.organizations;
  v_ext text;
  v_ext_pet uuid;
  v_chip_pet uuid;
  v_pet uuid;
  v_new_pet boolean := false;
  v_guardianship uuid;
  v_record uuid;
  v_conflict text;
  v_account_email text;
  v_sp private.shelter_pets;
  v_old_pet uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_token)), 0) < 32 then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  select t.* into v_tok from private.secure_tokens t
  where t.token_digest = private.cl07_token_digest(p_token) and t.purpose = 'adoption_activation';
  if v_tok.id is null then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;

  -- Lock order: shelter pet, activation, token, pet.
  select s.* into v_sp from private.shelter_pets s
  where s.id = (select a.shelter_pet_id from private.adoption_activations a where a.id = v_tok.target_id) for update;
  select a.* into v_act from private.adoption_activations a where a.id = v_tok.target_id for update;
  select t.* into v_tok from private.secure_tokens t where t.id = v_tok.id for update;
  if v_act.status = 'accepted' and v_act.accepted_by = v_user then
    return query select 'already_accepted'::text, v_act.id, v_act.resulting_pet_id, v_act.resulting_guardianship_id,
                        v_act.adoption_record_id, null::text;
    return;
  end if;
  if v_act.status = 'invited' and (coalesce(v_tok.expires_at, 'infinity') <= clock_timestamp()
                                   or coalesce(v_act.expires_at, 'infinity') <= clock_timestamp()) then
    perform private.cl07_expire(v_act.id);
    return query select 'expired'::text, v_act.id, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  if v_act.status <> 'invited' or v_tok.used_at is not null or v_tok.revoked_at is not null then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  if v_sp.id is not null and v_sp.custody_status <> 'in_care' then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  select o.* into v_org from public.organizations o where o.id = v_act.shelter_organization_id;
  if v_org.status <> 'active' or v_org.organization_type_code not in ('shelter', 'rescue') then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  select u.email into v_account_email from auth.users u where u.id = v_user;

  -- Resolve the pet.
  v_ext := private.cl07_external_id(v_act.shelter_organization_id, v_act.source_animal_id);
  if v_ext is not null then
    select e.pet_id into v_ext_pet from public.pet_external_identifiers e
    where e.source_system_id = v_act.source_system_id and e.external_identifier = v_ext
      and e.pet_id is distinct from v_sp.pet_id;
  end if;
  if v_act.microchip_number is not null then
    select i.pet_id into v_chip_pet from public.pet_identifiers i
    where i.identifier_type = 'microchip' and private.cl07_normalize_chip(i.identifier_value) = v_act.microchip_number
      and i.pet_id is distinct from v_sp.pet_id
    order by i.created_at limit 1;
  end if;

  if v_act.created_by = v_user then
    v_conflict := 'recorder_is_invitee';
  elsif v_ext_pet is not null then
    -- The shelter's animal is already on a pet: only that pet's own primary
    -- Guardian continues (no second pet); anyone else goes to review.
    if private.is_active_guardian(v_ext_pet, v_user, array['primary'])
       and (p_link_existing_pet_id is null or p_link_existing_pet_id = v_ext_pet) then
      v_pet := v_ext_pet;
    else
      v_conflict := 'existing_external_id';
    end if;
  elsif p_link_existing_pet_id is not null then
    if not private.is_active_guardian(p_link_existing_pet_id, v_user, array['primary', 'co_guardian']) then
      raise exception 'You can link only a pet you are a Guardian of' using errcode = '42501';
    end if;
    if v_chip_pet is distinct from p_link_existing_pet_id then
      raise exception 'Only a pet with the same microchip can be linked' using errcode = '23514', hint = 'microchip_mismatch';
    end if;
    if not private.is_active_guardian(p_link_existing_pet_id, v_user, array['primary']) then
      v_conflict := 'other_guardian';
    else
      v_pet := p_link_existing_pet_id;
    end if;
  elsif v_chip_pet is not null and not private.is_active_guardian(v_chip_pet, v_user, array['primary']) then
    -- The microchip is on a pet with a different (or no) primary Guardian.
    v_conflict := 'other_guardian';
  end if;

  if v_conflict is not null then
    update private.adoption_activations a
    set status = 'conflict', conflict_reason = v_conflict, conflict_at = clock_timestamp(),
        responded_by = v_user, responded_at = clock_timestamp(), responder_account_email = lower(v_account_email)
    where a.id = v_act.id;
    perform private.cl07_close_tokens(v_act.id, v_tok.id);
    perform private.cl07_audit(v_user, 'adoption_activation.conflict', v_act.id, 'refused',
                               jsonb_build_object('reason', v_conflict));
    return query select 'conflict'::text, v_act.id, null::uuid, null::uuid, null::uuid, v_conflict;
    return;
  end if;

  if v_pet is null then
    -- The shelter's pet itself moves to the Guardian. An adoption recorded
    -- before shelter pets existed gets its pet now.
    if v_sp.id is null then
      update private.adoption_activations a
      set shelter_pet_id = private.s1_create(v_act.shelter_organization_id, coalesce(v_act.created_by, v_user), null,
            v_act.source_animal_id, v_act.pet_name, v_act.species, v_act.breed, v_act.sex, v_act.approximate_birth_date,
            v_act.microchip_number, v_act.report_card)
      where a.id = v_act.id returning a.shelter_pet_id into v_act.shelter_pet_id;
      select s.* into v_sp from private.shelter_pets s where s.id = v_act.shelter_pet_id for update;
    end if;
    v_pet := v_sp.pet_id;
    -- The shelter's staff member stays on the custody record, not on the pet.
    update public.pets p set created_by = v_user, adopted_self_reported = true where p.id = v_pet;
    v_new_pet := true;
    insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, started_by)
    values (v_pet, v_user, 'primary', 'active', clock_timestamp(), 'shelter_activation', v_user)
    returning id into v_guardianship;
    update public.pets p set guardianship_revision = p.guardianship_revision + 1 where p.id = v_pet;
    perform private.db1b_log_pet_event(v_pet, 'guardianship_started', v_user, 'invitee', v_guardianship, v_act.id,
                                       null, 'primary', 'shelter_activation');
  else
    perform 1 from public.pets p where p.id = v_pet for update;
    if not private.is_active_guardian(v_pet, v_user, array['primary'])
       or (select p.record_status from public.pets p where p.id = v_pet) <> 'active' then
      return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
      return;
    end if;
    select g.id into v_guardianship from public.guardianships g
    where g.pet_id = v_pet and g.guardian_id = v_user and g.relationship = 'primary' and g.ended_at is null;
  end if;

  -- The Guardian linked a pet they already had. The shelter's entry for the
  -- same animal retires, and its card moves to the Guardian's pet unless that
  -- pet already has a verified card of its own.
  if v_sp.id is not null and v_sp.pet_id <> v_pet then
    v_old_pet := v_sp.pet_id;
    if exists (select 1 from public.pet_adoption_records r where r.pet_id = v_pet and r.record_status = 'verified') then
      update public.pawsport_certificates c
      set status = 'revoked', revoked_at = now(), revoke_reason = 'The pet already has a ShelterCARD'
      where c.shelter_pet_id = v_sp.id and c.status = 'active';
    else
      update public.pawsport_certificates c set pet_id = v_pet where c.shelter_pet_id = v_sp.id;
    end if;
    delete from public.pet_external_identifiers e where e.pet_id = v_old_pet;
    delete from public.pet_identifiers i where i.pet_id = v_old_pet and i.identifier_type = 'microchip';
    update public.pets p
    set record_status = 'withdrawn', record_status_changed_at = clock_timestamp(), status_revision = p.status_revision + 1
    where p.id = v_old_pet;
  end if;

  if v_ext is not null then
    insert into public.pet_external_identifiers(pet_id, source_system_id, external_identifier)
    values (v_pet, v_act.source_system_id, v_ext)
    on conflict (source_system_id, external_identifier) do update set last_seen_at = now();
  end if;

  v_record := private.db1b_record_adoption(v_pet, 'shelter_record', 'shelter_verified', null, null,
                                           v_act.adoption_date, v_org.public_name, v_act.created_by,
                                           clock_timestamp(), v_act.id);
  update public.pet_adoption_records r
  set shelter_organization_id = coalesce(r.shelter_organization_id, v_act.shelter_organization_id)
  where r.id = v_record;
  update public.pets p set shelter_confirmed_at = coalesce(p.shelter_confirmed_at, clock_timestamp()) where p.id = v_pet;

  if v_sp.id is null then
    v_sp.id := private.s1_record_completed(v_act, v_pet, clock_timestamp());
  else
    update private.shelter_pets s
    set custody_status = 'adopted', custody_ended_at = clock_timestamp(), pet_id = v_pet, adoptable_at = null, adoptable_by = null
    where s.id = v_sp.id;
  end if;

  update private.adoption_activations a
  set status = 'accepted', accepted_by = v_user, accepted_at = clock_timestamp(),
      responded_by = v_user, responded_at = clock_timestamp(), responder_account_email = lower(v_account_email),
      resulting_pet_id = v_pet, resulting_guardianship_id = v_guardianship, adoption_record_id = v_record
  where a.id = v_act.id;
  perform private.cl07_close_tokens(v_act.id, v_tok.id);
  perform private.cl07_audit(v_user, 'adoption_activation.accepted', v_act.id, 'success',
    jsonb_build_object('pet_id', v_pet, 'new_pet', v_new_pet, 'shelter_pet_id', v_sp.id, 'adoption_record_id', v_record,
                       'email_matches', lower(v_account_email) is not distinct from v_act.adopter_email));
  return query select 'accepted'::text, v_act.id, v_pet, v_guardianship, v_record, null::text;
end $$;

-------------------------------------------------------------------------------
-- 7. Adoptions recorded before this migration
-------------------------------------------------------------------------------
-- invited_at was also set when only a sign-up code was issued.
update private.adoption_activations a set invited_at = null
where a.invited_at is not null
  and not exists (select 1 from private.adoption_activation_deliveries d
                  where d.activation_id = a.id and d.delivery_kind = 'invitation' and d.status = 'sent');

-- Completed adoptions keep their pet, Guardian, record and card; they gain a
-- custody record. Open ones at a verified shelter get their pet and card now.
-- An open adoption whose animal id is taken is left for acceptance to resolve.
do $$
declare
  v_act private.adoption_activations;
  v_id uuid;
begin
  for v_act in
    select a.* from private.adoption_activations a
    where a.status = 'accepted' and a.resulting_pet_id is not null and a.shelter_pet_id is null
    order by a.accepted_at, a.id
  loop
    v_id := private.s1_record_completed(v_act, v_act.resulting_pet_id, v_act.accepted_at);
  end loop;
  for v_act in
    select a.* from private.adoption_activations a
    join public.organizations o on o.id = a.shelter_organization_id
    where a.status in ('staged', 'invited') and coalesce(a.expires_at > now(), true) and a.shelter_pet_id is null
      and o.status = 'active' and o.verified_at is not null and o.organization_type_code in ('shelter', 'rescue')
    order by a.created_at, a.id
  loop
    continue when exists (select 1 from public.pet_external_identifiers e
                          where e.source_system_id = v_act.source_system_id
                            and e.external_identifier = private.cl07_external_id(v_act.shelter_organization_id, v_act.source_animal_id));
    v_id := private.s1_create(v_act.shelter_organization_id,
      coalesce(v_act.created_by, (select o.created_by from public.organizations o where o.id = v_act.shelter_organization_id)),
      null, v_act.source_animal_id, v_act.pet_name, v_act.species, v_act.breed, v_act.sex, v_act.approximate_birth_date,
      v_act.microchip_number, v_act.report_card);
    update private.adoption_activations a set shelter_pet_id = v_id where a.id = v_act.id;
  end loop;
end $$;

-------------------------------------------------------------------------------
-- 8. Grants
-------------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.s1_certification_append_only()', 'private.s1_certificate_stands(public.pawsport_certificates)',
    'private.s1_certificate_shelter()', 'private.s1_audit(uuid, text, uuid, jsonb)', 'private.s1_lock_for_staff(uuid)',
    'private.s1_parse_pet(jsonb)', 'private.s1_parse_health_facts(jsonb)', 'private.s1_sync(uuid, uuid)',
    'private.s1_create(uuid, uuid, uuid, text, text, text, text, text, date, text, jsonb)',
    'private.s1_record_completed(private.adoption_activations, uuid, timestamptz)',
    'private.s1_invite_status(text, timestamptz, text)', 'private.s1_clear_contact()']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.add_shelter_pet(uuid, jsonb, jsonb, uuid)', 'public.update_shelter_pet(uuid, jsonb)',
    'public.save_shelter_pet_report_card(uuid, jsonb)', 'public.certify_shelter_pet(uuid, text, jsonb)',
    'public.set_shelter_pet_adoptable(uuid, boolean)', 'public.name_shelter_pet_guardian(uuid, jsonb)',
    'public.correct_adoption_adopter(uuid, text, text)', 'public.withdraw_shelter_pet(uuid, text)',
    'public.list_shelter_pets(uuid, text, text, text, integer, integer)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

comment on function public.list_shelter_pets(uuid, text, text, text, integer, integer) is
  '#607 S1: shelter pets with card, certification and invitation state. One shelter for its active members; every shelter (null organization) for platform administrators. Never returns the adopter to the shelter once the pet is adopted.';

-- CL-07 (#442, packet J2): shelter adoption activation, manual source path.
-- Contract: docs/data/ADOPTION-ACTIVATION-CL-07.md. Founder approval: #442
-- comment 7576093895 (2026-12-10); P-CL07-2 defaults approved: invitations
-- expire 30 days after delivery, unaccepted activations are purged after 90
-- days. P-CL07-1 (consent wording) and P-CL07-3 (providers) stay parked.
--
-- A shelter or rescue member records an adoption the shelter performed. The
-- adopter gets one invitation (and at most one reminder) carrying a
-- single-use token. Accepting it, signed in, creates (or links) the pet, the
-- primary guardianship and a verified adoption record with source
-- `shelter_record`, so the pet is certified under IF-05 with no new rule.
--
-- Nothing here sends email. A provider-backed Edge Function (J1's adoption
-- verification outreach function, or a sibling) claims due deliveries with
-- the service role, receives the raw token once, sends, and reports the
-- outcome. Only token digests are stored.
--
-- Privacy: activations live in `private` with no client grants. The adopter's
-- email and name are returned only to the recording shelter's active members,
-- platform administrators and the service-role delivery claim. No clinical
-- data is accepted (unknown fields are refused).
--
-- Out of scope here: the CSV batch (stage_adoption_activation_batch) and
-- provider feeds; platform resolution of conflicts.
--
-- Namespacing (assumption recorded on #442): the `manual` source system is
-- shared by every shelter, so the idempotency key is unique per shelter
-- (shelter, source system, source adoption id), and the shelter animal id is
-- stored in pet_external_identifiers as '<shelter organization id>:<animal id>'.

-------------------------------------------------------------------------------
-- 1. Shared vocabulary
-------------------------------------------------------------------------------
alter table private.secure_tokens drop constraint secure_tokens_purpose_check;
alter table private.secure_tokens add constraint secure_tokens_purpose_check
  check (purpose in ('pet_passport', 'guardian_redemption', 'partner_offer', 'shelter_transfer',
                     'adoption_verification', 'guardianship_invitation', 'adoption_activation'));

alter table public.pet_adoption_records drop constraint pet_adoption_records_first_verification_path_check;
alter table public.pet_adoption_records add constraint pet_adoption_records_first_verification_path_check
  check (first_verification_path in ('shelter_confirmation', 'administrator_evidence_review', 'shelter_record'));

alter table public.pet_adoption_record_sources drop constraint pet_adoption_record_sources_verification_path_check;
alter table public.pet_adoption_record_sources add constraint pet_adoption_record_sources_verification_path_check
  check (verification_path in ('shelter_confirmation', 'administrator_evidence_review', 'shelter_record'));

alter table public.guardianships drop constraint guardianships_start_reason_check;
alter table public.guardianships add constraint guardianships_start_reason_check
  check (start_reason in ('legacy', 'server', 'onboarding', 'invitation', 'transfer', 'administrator', 'shelter_activation'));

-- PLACEHOLDER (P-CL07-1, parked): the consent basis value set. The two codes
-- come from the CL-07 design; the wording a shelter's adoption agreement must
-- contain, and its legal review, are not decided. Codes only: no consent text
-- is stored or shown from here. Changing the set is a migration.
create table private.adoption_activation_consent_bases (
  code text primary key check (code ~ '^[a-z][a-z_]{1,48}$'),
  decision_status text not null default 'placeholder' check (decision_status in ('placeholder', 'approved')),
  is_active boolean not null default true,
  note text not null,
  created_at timestamptz not null default clock_timestamp()
);
insert into private.adoption_activation_consent_bases(code, note) values
  ('adoption_agreement', 'PLACEHOLDER pending P-CL07-1: the shelter''s adoption agreement tells the adopter about ShelterPawtners. Wording and legal review not decided.'),
  ('adopter_requested', 'PLACEHOLDER pending P-CL07-1: the adopter asked the shelter to send the invitation. Wording and legal review not decided.');
alter table private.adoption_activation_consent_bases enable row level security;
revoke all on table private.adoption_activation_consent_bases from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Activations and their deliveries (private; RPCs only)
-------------------------------------------------------------------------------
create table private.adoption_activations (
  id uuid primary key default gen_random_uuid(),
  shelter_organization_id uuid not null references public.organizations(id) on delete restrict,
  created_by uuid references public.profiles(id) on delete set null,
  source_system_id uuid not null references public.source_systems(id),
  import_job_id uuid references public.import_jobs(id) on delete set null,
  source_animal_id text check (source_animal_id is null or (btrim(source_animal_id) <> '' and char_length(source_animal_id) <= 100)),
  source_adoption_id text not null check (btrim(source_adoption_id) <> '' and char_length(source_adoption_id) <= 100),
  adopter_email text check (adopter_email is null or char_length(adopter_email) <= 254),
  adopter_name text check (adopter_name is null or char_length(adopter_name) <= 200),
  pet_name text not null check (btrim(pet_name) <> '' and char_length(pet_name) <= 100),
  species text not null check (btrim(species) <> '' and char_length(species) <= 50),
  breed text check (breed is null or char_length(breed) <= 100),
  sex text check (sex is null or sex in ('female', 'male', 'unknown')),
  approximate_birth_date date,
  microchip_number text check (microchip_number is null or microchip_number ~ '^[0-9A-Z]{9,15}$'),
  adoption_date date not null,
  consent_basis text not null references private.adoption_activation_consent_bases(code),
  status text not null default 'staged'
    check (status in ('staged', 'invited', 'accepted', 'declined', 'expired', 'withdrawn', 'conflict', 'purged')),
  token_id uuid references private.secure_tokens(id) on delete set null,
  invited_at timestamptz,
  reminder_sent_at timestamptz,
  expires_at timestamptz,
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz,
  responder_account_email text check (responder_account_email is null or char_length(responder_account_email) <= 254),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  resulting_pet_id uuid references public.pets(id) on delete set null,
  resulting_guardianship_id uuid references public.guardianships(id) on delete set null,
  adoption_record_id uuid references public.pet_adoption_records(id) on delete set null,
  conflict_reason text check (conflict_reason is null
    or conflict_reason in ('existing_external_id', 'other_guardian', 'recorder_is_invitee')),
  conflict_at timestamptz,
  withdrawn_by uuid references public.profiles(id) on delete set null,
  withdrawn_at timestamptz,
  withdraw_reason text check (withdraw_reason is null or char_length(withdraw_reason) <= 1000),
  contact_cleared_at timestamptz,
  purged_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint adoption_activations_key unique (shelter_organization_id, source_system_id, source_adoption_id),
  check (status not in ('staged', 'invited') or (adopter_email is not null and adopter_name is not null)),
  check (status <> 'accepted' or (accepted_by is not null and accepted_at is not null and resulting_pet_id is not null)),
  check ((status = 'conflict') = (conflict_reason is not null)),
  check (status <> 'withdrawn' or withdrawn_at is not null),
  check (status <> 'purged' or (purged_at is not null and adopter_email is null and adopter_name is null
                                and responder_account_email is null and microchip_number is null))
);
create index adoption_activations_shelter_list on private.adoption_activations(shelter_organization_id, created_at desc);
create index adoption_activations_open on private.adoption_activations(status, expires_at) where status in ('staged', 'invited', 'conflict');
create index adoption_activations_token on private.adoption_activations(token_id);
create index adoption_activations_created_by on private.adoption_activations(created_by);
create index adoption_activations_pet on private.adoption_activations(resulting_pet_id);
create index adoption_activations_source_system on private.adoption_activations(source_system_id);
create index adoption_activations_import_job on private.adoption_activations(import_job_id);
create index adoption_activations_guardianship on private.adoption_activations(resulting_guardianship_id);
create index adoption_activations_adoption_record on private.adoption_activations(adoption_record_id);
create index adoption_activations_consent_basis on private.adoption_activations(consent_basis);
create trigger adoption_activations_touch before update on private.adoption_activations
  for each row execute function private.touch();

comment on table private.adoption_activations is
  'CL-07: adoptions recorded by a shelter or rescue, each inviting its adopter once (plus at most one reminder) to claim the pet''s PawsPort, already verified. RPCs only. Adopter contact data is visible to the recording shelter''s active members and platform administrators only, used for the invitation and reminder only, and cleared by purge_adoption_activations.';
comment on column private.adoption_activations.consent_basis is
  'PLACEHOLDER value set (P-CL07-1, parked): see private.adoption_activation_consent_bases. No consent wording is decided.';
comment on column private.adoption_activations.source_animal_id is
  'The shelter''s own animal id. Stored in pet_external_identifiers as ''<shelter organization id>:<animal id>'' because the manual source system is shared.';

create table private.adoption_activation_deliveries (
  id uuid primary key default gen_random_uuid(),
  activation_id uuid not null references private.adoption_activations(id) on delete cascade,
  delivery_kind text not null check (delivery_kind in ('invitation', 'reminder')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'cancelled')),
  requested_by uuid references public.profiles(id) on delete set null,
  token_id uuid references private.secure_tokens(id) on delete set null,
  lease_token uuid,
  lease_expires_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[a-z0-9_]{1,40}$'),
  sent_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint adoption_activation_deliveries_once unique (activation_id, delivery_kind),
  check ((status = 'sent') = (sent_at is not null))
);
create index adoption_activation_deliveries_due on private.adoption_activation_deliveries(created_at) where status = 'pending';
create index adoption_activation_deliveries_token on private.adoption_activation_deliveries(token_id);
create index adoption_activation_deliveries_requested_by on private.adoption_activation_deliveries(requested_by);
create trigger adoption_activation_deliveries_touch before update on private.adoption_activation_deliveries
  for each row execute function private.touch();

comment on table private.adoption_activation_deliveries is
  'CL-07 invitation and reminder deliveries, claimed with a lease by the service-role mailer. A token is minted at each claim (the raw value goes only to the mailer); a reported failure revokes that attempt''s token.';

alter table private.adoption_activations enable row level security;
alter table private.adoption_activation_deliveries enable row level security;
revoke all on table private.adoption_activations from public, anon, authenticated;
revoke all on table private.adoption_activation_deliveries from public, anon, authenticated;

-- The adoption record source points at the activation it came from.
alter table public.pet_adoption_record_sources
  add column adoption_activation_id uuid unique references private.adoption_activations(id) on delete set null;
alter table public.pet_adoption_record_sources add constraint pet_adoption_record_sources_activation_path_check
  check (adoption_activation_id is null
         or (verification_path = 'shelter_record'
             and adoption_verification_request_id is null and adoption_evidence_review_id is null));

-------------------------------------------------------------------------------
-- 3. The canonical adoption writer learns the shelter_record path
-------------------------------------------------------------------------------
-- Same behaviour as DB-1 B; adds p_activation_id (defaulted, so existing
-- nine-argument callers are unchanged) and logs shelter_record as 'shelter'.
drop function private.db1b_record_adoption(uuid, text, text, uuid, uuid, date, text, uuid, timestamptz);
create function private.db1b_record_adoption(
  p_pet_id uuid, p_path text, p_provenance text,
  p_request_id uuid, p_review_id uuid,
  p_adoption_date date, p_shelter_name text, p_verified_by uuid, p_verified_at timestamptz,
  p_activation_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_rec public.pet_adoption_records;
  v_is_demo boolean;
  v_new_rank smallint;
  v_old_rank smallint;
  v_role text := case when p_path in ('shelter_confirmation', 'shelter_record') then 'shelter' else 'platform_admin' end;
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
                                                 adoption_activation_id,
                                                 reported_adoption_date, shelter_name, verified_by, verified_at, is_demo)
  values (v_rec.id, p_pet_id, p_path, p_provenance, p_request_id, p_review_id, p_activation_id, p_adoption_date,
          nullif(btrim(p_shelter_name), ''), p_verified_by, p_verified_at, v_is_demo);
  return v_rec.id;
end $$;
revoke all on function private.db1b_record_adoption(uuid, text, text, uuid, uuid, date, text, uuid, timestamptz, uuid)
  from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Internal helpers
-------------------------------------------------------------------------------
-- Constants (tunable by migration; P-CL07-2 approved values).
create function private.cl07_invitation_ttl() returns interval
language sql immutable set search_path = '' as $$ select interval '30 days' $$;
create function private.cl07_retention() returns interval
language sql immutable set search_path = '' as $$ select interval '90 days' $$;
create function private.cl07_max_delivery_attempts() returns integer
language sql immutable set search_path = '' as $$ select 5 $$;

-- An active member of an active shelter or rescue.
create function private.cl07_is_shelter_member(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_org is not null and p_user is not null and exists (
    select 1 from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = p_org and o.status = 'active' and o.organization_type_code in ('shelter', 'rescue')
      and m.user_id = p_user and m.status = 'active')
$$;

create function private.cl07_token_digest(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(convert_to(btrim(coalesce(p_token, '')), 'UTF8'), 'sha256'), 'hex')
$$;

create function private.cl07_normalize_chip(p_value text) returns text
language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(upper(coalesce(p_value, '')), '[^0-9A-Z]', '', 'g'), '')
$$;

create function private.cl07_external_id(p_org uuid, p_animal text) returns text
language sql immutable set search_path = '' as $$
  select case when nullif(btrim(p_animal), '') is null then null else p_org::text || ':' || btrim(p_animal) end
$$;

create function private.cl07_audit(p_actor uuid, p_action text, p_activation_id uuid, p_outcome text, p_context jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor, p_action, 'adoption_activation', p_activation_id, p_outcome, coalesce(p_context, '{}'::jsonb));
$$;

-- Close every live token and pending delivery of an activation.
create function private.cl07_close_tokens(p_activation_id uuid, p_used_token_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.secure_tokens t
  set used_at = case when t.id = p_used_token_id then clock_timestamp() else t.used_at end,
      revoked_at = case when t.id = p_used_token_id then t.revoked_at else clock_timestamp() end
  where t.purpose = 'adoption_activation' and t.target_id = p_activation_id
    and t.used_at is null and t.revoked_at is null;
  update private.adoption_activation_deliveries d
  set status = 'cancelled', lease_expires_at = null
  where d.activation_id = p_activation_id and d.status = 'pending';
end $$;

-- Mark an invited activation expired (no exception, so the change persists).
create function private.cl07_expire(p_activation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.adoption_activations a set status = 'expired'
  where a.id = p_activation_id and a.status = 'invited';
  perform private.cl07_close_tokens(p_activation_id);
  perform private.cl07_audit(null, 'adoption_activation.expired', p_activation_id, 'success', '{}'::jsonb);
end $$;

-- Validate the jsonb row (manual source). Raises 22023 on bad input.
create function private.cl07_parse(p_row jsonb)
returns table(source_adoption_id text, source_animal_id text, adopter_email text, adopter_name text,
              pet_name text, species text, breed text, sex text, approximate_birth_date date,
              microchip_number text, adoption_date date, consent_basis text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_key text;
  v_allowed text[] := array['source_adoption_id', 'source_animal_id', 'adopter_email', 'adopter_name', 'pet_name',
                            'species', 'breed', 'sex', 'approximate_birth_date', 'microchip_number',
                            'adoption_date', 'consent_basis'];
  v_email text;
  v_chip text;
  v_adopted date;
  v_birth date;
  v_sex text;
begin
  if p_row is null or jsonb_typeof(p_row) <> 'object' then
    raise exception 'The adoption must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_row) loop
    if not v_key = any(v_allowed) then
      -- Refuses clinical or any other unlisted data.
      raise exception 'Unknown field: %', v_key using errcode = '22023', hint = 'allowed: ' || array_to_string(v_allowed, ', ');
    end if;
    if jsonb_typeof(p_row -> v_key) not in ('string', 'null') then
      raise exception 'Field % must be text', v_key using errcode = '22023';
    end if;
  end loop;

  if coalesce(btrim(p_row ->> 'source_adoption_id'), '') = '' or char_length(btrim(p_row ->> 'source_adoption_id')) > 100 then
    raise exception 'An adoption id (up to 100 characters) is required' using errcode = '22023';
  end if;
  if char_length(btrim(p_row ->> 'source_animal_id')) > 100 then
    raise exception 'The animal id is too long' using errcode = '22023';
  end if;
  v_email := lower(btrim(p_row ->> 'adopter_email'));
  if v_email is null or char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'A valid adopter email is required' using errcode = '22023';
  end if;
  if coalesce(btrim(p_row ->> 'adopter_name'), '') = '' or char_length(btrim(p_row ->> 'adopter_name')) > 200 then
    raise exception 'The adopter''s name is required' using errcode = '22023';
  end if;
  if coalesce(btrim(p_row ->> 'pet_name'), '') = '' or char_length(btrim(p_row ->> 'pet_name')) > 100 then
    raise exception 'The pet''s name is required' using errcode = '22023';
  end if;
  if coalesce(btrim(p_row ->> 'species'), '') = '' or char_length(btrim(p_row ->> 'species')) > 50 then
    raise exception 'The pet''s species is required' using errcode = '22023';
  end if;
  if char_length(btrim(p_row ->> 'breed')) > 100 then
    raise exception 'The breed is too long' using errcode = '22023';
  end if;
  v_sex := lower(nullif(btrim(p_row ->> 'sex'), ''));
  if v_sex is not null and v_sex not in ('female', 'male', 'unknown') then
    raise exception 'Sex must be female, male or unknown' using errcode = '22023';
  end if;
  begin
    v_adopted := nullif(btrim(p_row ->> 'adoption_date'), '')::date;
    v_birth := nullif(btrim(p_row ->> 'approximate_birth_date'), '')::date;
  exception when others then
    raise exception 'Dates must be YYYY-MM-DD' using errcode = '22023';
  end;
  if v_adopted is null or v_adopted > current_date or v_adopted < date '1990-01-01' then
    raise exception 'A valid adoption date, not in the future, is required' using errcode = '22023';
  end if;
  if v_birth is not null and (v_birth > current_date or v_birth > v_adopted) then
    raise exception 'The birth date cannot be after the adoption date' using errcode = '22023';
  end if;
  v_chip := private.cl07_normalize_chip(p_row ->> 'microchip_number');
  if v_chip is not null and v_chip !~ '^[0-9A-Z]{9,15}$' then
    raise exception 'A microchip number has 9 to 15 letters or digits' using errcode = '22023';
  end if;
  if not exists (select 1 from private.adoption_activation_consent_bases c
                 where c.code = btrim(p_row ->> 'consent_basis') and c.is_active) then
    raise exception 'Unknown consent basis' using errcode = '22023';
  end if;

  return query select btrim(p_row ->> 'source_adoption_id'), nullif(btrim(p_row ->> 'source_animal_id'), ''), v_email,
    btrim(p_row ->> 'adopter_name'), btrim(p_row ->> 'pet_name'), lower(btrim(p_row ->> 'species')),
    nullif(btrim(p_row ->> 'breed'), ''), v_sex, v_birth, v_chip, v_adopted, btrim(p_row ->> 'consent_basis');
end $$;

-------------------------------------------------------------------------------
-- 5. Shelter commands
-------------------------------------------------------------------------------
-- Stage one adoption (manual source). Re-sending the same source adoption id
-- returns the same row; its fields change only while it is still staged.
create function public.record_adoption_activation(p_shelter_organization_id uuid, p_activation jsonb)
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
    if v_ext is not null and exists (select 1 from public.pet_external_identifiers e
                                     where e.source_system_id = v_source and e.external_identifier = v_ext) then
      update private.adoption_activations a
      set status = 'conflict', conflict_reason = 'existing_external_id', conflict_at = clock_timestamp()
      where a.id = v_id;
      v_status := 'conflict';
    end if;
    perform private.cl07_audit(v_user, 'adoption_activation.recorded', v_id, 'success',
                               jsonb_build_object('shelter_organization_id', p_shelter_organization_id, 'status', v_status));
    return query select v_id, v_status, true;
    return;
  end if;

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
                                   where e.source_system_id = v_source and e.external_identifier = v_ext) then
    update private.adoption_activations a
    set status = 'conflict', conflict_reason = 'existing_external_id', conflict_at = clock_timestamp()
    where a.id = v_cur.id;
    v_status := 'conflict';
  end if;
  perform private.cl07_audit(v_user, 'adoption_activation.updated', v_cur.id, 'success',
                             jsonb_build_object('status', v_status));
  return query select v_cur.id, v_status, true;
end $$;

-- Queue the invitation; once it is sent, a second call queues the single
-- reminder. Returns the delivery queued (or already queued).
create function public.send_adoption_activation(p_activation_id uuid)
returns table(activation_id uuid, status text, delivery_kind text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_inv private.adoption_activation_deliveries;
  v_rem private.adoption_activation_deliveries;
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
    perform private.cl07_expire(v_act.id);
    return query select v_act.id, 'expired'::text, null::text, true;
    return;
  end if;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'This adoption cannot be sent (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;

  select * into v_inv from private.adoption_activation_deliveries d
  where d.activation_id = v_act.id and d.delivery_kind = 'invitation' for update;
  select * into v_rem from private.adoption_activation_deliveries d
  where d.activation_id = v_act.id and d.delivery_kind = 'reminder' for update;

  if v_inv.id is null then
    insert into private.adoption_activation_deliveries(activation_id, delivery_kind, requested_by)
    values (v_act.id, 'invitation', v_user);
    update private.adoption_activations a set status = 'invited' where a.id = v_act.id;
    perform private.cl07_audit(v_user, 'adoption_activation.invitation_queued', v_act.id, 'success', '{}'::jsonb);
    return query select v_act.id, 'invited'::text, 'invitation'::text, true;
    return;
  end if;
  if v_inv.status = 'pending' then
    return query select v_act.id, v_act.status, 'invitation'::text, false;
    return;
  end if;
  if v_inv.status = 'failed' then
    -- The shelter may retry an invitation that could not be delivered.
    update private.adoption_activation_deliveries d
    set status = 'pending', attempt_count = 0, last_error_code = null, requested_by = v_user,
        lease_token = null, lease_expires_at = null
    where d.id = v_inv.id;
    perform private.cl07_audit(v_user, 'adoption_activation.invitation_requeued', v_act.id, 'success', '{}'::jsonb);
    return query select v_act.id, v_act.status, 'invitation'::text, true;
    return;
  end if;
  if v_rem.id is null then
    insert into private.adoption_activation_deliveries(activation_id, delivery_kind, requested_by)
    values (v_act.id, 'reminder', v_user);
    perform private.cl07_audit(v_user, 'adoption_activation.reminder_queued', v_act.id, 'success', '{}'::jsonb);
    return query select v_act.id, v_act.status, 'reminder'::text, true;
    return;
  end if;
  -- At most one reminder.
  return query select v_act.id, v_act.status, 'reminder'::text, false;
end $$;

create function public.withdraw_adoption_activation(p_activation_id uuid, p_reason text)
returns table(activation_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;
  select * into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if v_act.status = 'withdrawn' then
    return query select v_act.id, v_act.status, false;
    return;
  end if;
  if v_act.status not in ('staged', 'invited', 'conflict') then
    raise exception 'This adoption cannot be withdrawn (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;
  update private.adoption_activations a
  set status = 'withdrawn', withdrawn_by = v_user, withdrawn_at = clock_timestamp(),
      withdraw_reason = left(btrim(p_reason), 1000), conflict_reason = null
  where a.id = v_act.id;
  perform private.cl07_close_tokens(v_act.id);
  perform private.cl07_audit(v_user, 'adoption_activation.withdrawn', v_act.id, 'success',
                             jsonb_build_object('from', v_act.status));
  return query select v_act.id, 'withdrawn'::text, true;
end $$;

-- The recording shelter's list (its active members), or, for a platform
-- administrator, any shelter's list or (null organization) every activation
-- needing review. The adopter's email is shown only here.
create function public.list_adoption_activations(p_shelter_organization_id uuid, p_status text default null)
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
         a.conflict_reason, a.source_adoption_id, a.source_animal_id, a.adopter_name, a.adopter_email,
         a.pet_name, a.species, a.breed, a.sex, a.microchip_number, a.adoption_date,
         i.status, r.status, a.invited_at, a.reminder_sent_at, a.expires_at, a.accepted_at, a.resulting_pet_id,
         coalesce(a.status = 'staged' or (a.status = 'invited' and i.status = 'failed'), false),
         coalesce(a.status = 'invited' and i.status = 'sent' and r.id is null and a.expires_at > now(), false),
         a.status in ('staged', 'invited', 'conflict'),
         a.created_at, a.updated_at
  from private.adoption_activations a
  left join private.adoption_activation_deliveries i on i.activation_id = a.id and i.delivery_kind = 'invitation'
  left join private.adoption_activation_deliveries r on r.activation_id = a.id and r.delivery_kind = 'reminder'
  where (p_shelter_organization_id is null or a.shelter_organization_id = p_shelter_organization_id)
    and (p_shelter_organization_id is not null or a.status = 'conflict')
    and (p_status is null or a.status = p_status)
  order by a.created_at desc, a.id;
end $$;

-------------------------------------------------------------------------------
-- 6. Invitee commands (signed in; possession of a live token is the authority)
-------------------------------------------------------------------------------
-- availability: open | expired | closed. No row for an unknown token.
-- link_candidate_pet_ids: the caller's own pets (as primary) with the same
-- microchip, which the accept screen may offer to link.
create function public.preview_adoption_activation(p_token text)
returns table(availability text, shelter_name text, pet_name text, species text, breed text, sex text,
              adoption_date date, expires_at timestamptz, link_candidate_pet_ids uuid[])
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_tok private.secure_tokens;
  v_act private.adoption_activations;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_token)), 0) < 32 then
    return;
  end if;
  select t.* into v_tok from private.secure_tokens t
  where t.token_digest = private.cl07_token_digest(p_token) and t.purpose = 'adoption_activation';
  if v_tok.id is null then
    return;
  end if;
  select a.* into v_act from private.adoption_activations a where a.id = v_tok.target_id;
  if v_act.id is null then
    return;
  end if;
  return query
  select case
           when v_act.status = 'invited' and v_tok.used_at is null and v_tok.revoked_at is null
                and coalesce(v_tok.expires_at, 'infinity') > now() and coalesce(v_act.expires_at, 'infinity') > now() then 'open'
           when v_act.status in ('invited', 'expired') then 'expired'
           else 'closed' end,
         o.public_name, v_act.pet_name, v_act.species, v_act.breed, v_act.sex, v_act.adoption_date,
         least(v_tok.expires_at, v_act.expires_at),
         coalesce((select array_agg(i.pet_id order by i.pet_id) from public.pet_identifiers i
                   where v_act.microchip_number is not null and i.identifier_type = 'microchip'
                     and private.cl07_normalize_chip(i.identifier_value) = v_act.microchip_number
                     and private.is_active_guardian(i.pet_id, v_user, array['primary'])), '{}'::uuid[])
  from public.organizations o where o.id = v_act.shelter_organization_id;
end $$;

-- result: accepted | already_accepted | conflict | expired | unavailable.
create function public.accept_adoption_activation(p_token text, p_link_existing_pet_id uuid default null)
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

  -- Lock order: activation, then token, then pet.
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
    where e.source_system_id = v_act.source_system_id and e.external_identifier = v_ext;
  end if;
  if v_act.microchip_number is not null then
    select i.pet_id into v_chip_pet from public.pet_identifiers i
    where i.identifier_type = 'microchip' and private.cl07_normalize_chip(i.identifier_value) = v_act.microchip_number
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
    insert into public.pets(created_by, name, species, breed, sex, approximate_birth_date, adopted_self_reported, is_demo)
    values (v_user, v_act.pet_name, v_act.species, v_act.breed, v_act.sex, v_act.approximate_birth_date, true, v_act.is_demo)
    returning id into v_pet;
    v_new_pet := true;
    insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, started_by)
    values (v_pet, v_user, 'primary', 'active', clock_timestamp(), 'shelter_activation', v_user)
    returning id into v_guardianship;
    update public.pets p set guardianship_revision = p.guardianship_revision + 1 where p.id = v_pet;
    perform private.db1b_log_pet_event(v_pet, 'guardianship_started', v_user, 'invitee', v_guardianship, v_act.id,
                                       null, 'primary', 'shelter_activation');
    -- A microchip already on one of the invitee's pets stays there (the
    -- invitee chose not to link it); otherwise it is added as shelter-entered.
    if v_act.microchip_number is not null and v_chip_pet is null then
      insert into public.pet_identifiers(pet_id, identifier_type, identifier_value, verification_status, provenance_code, created_by)
      values (v_pet, 'microchip', v_act.microchip_number, 'unverified', 'shelter_entered', coalesce(v_act.created_by, v_user));
    end if;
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

  update private.adoption_activations a
  set status = 'accepted', accepted_by = v_user, accepted_at = clock_timestamp(),
      responded_by = v_user, responded_at = clock_timestamp(), responder_account_email = lower(v_account_email),
      resulting_pet_id = v_pet, resulting_guardianship_id = v_guardianship, adoption_record_id = v_record
  where a.id = v_act.id;
  perform private.cl07_close_tokens(v_act.id, v_tok.id);
  perform private.cl07_audit(v_user, 'adoption_activation.accepted', v_act.id, 'success',
    jsonb_build_object('pet_id', v_pet, 'new_pet', v_new_pet, 'adoption_record_id', v_record,
                       'email_matches', lower(v_account_email) is not distinct from v_act.adopter_email));
  return query select 'accepted'::text, v_act.id, v_pet, v_guardianship, v_record, null::text;
end $$;

-- result: declined | unavailable.
create function public.decline_adoption_activation(p_token text)
returns table(result text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_tok private.secure_tokens;
  v_act private.adoption_activations;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_token)), 0) < 32 then
    return query select 'unavailable'::text;
    return;
  end if;
  select t.* into v_tok from private.secure_tokens t
  where t.token_digest = private.cl07_token_digest(p_token) and t.purpose = 'adoption_activation';
  if v_tok.id is null then
    return query select 'unavailable'::text;
    return;
  end if;
  select a.* into v_act from private.adoption_activations a where a.id = v_tok.target_id for update;
  select t.* into v_tok from private.secure_tokens t where t.id = v_tok.id for update;
  if v_act.status <> 'invited' or v_tok.used_at is not null or v_tok.revoked_at is not null
     or coalesce(v_tok.expires_at, 'infinity') <= clock_timestamp()
     or coalesce(v_act.expires_at, 'infinity') <= clock_timestamp() then
    return query select 'unavailable'::text;
    return;
  end if;
  update private.adoption_activations a
  set status = 'declined', responded_by = v_user, responded_at = clock_timestamp()
  where a.id = v_act.id;
  perform private.cl07_close_tokens(v_act.id, v_tok.id);
  perform private.cl07_audit(v_user, 'adoption_activation.declined', v_act.id, 'success', '{}'::jsonb);
  return query select 'declined'::text;
end $$;

-------------------------------------------------------------------------------
-- 7. Delivery (service role only; the mailer Edge Function)
-------------------------------------------------------------------------------
-- Same lease contract as J1's claim_adoption_verification_outreach (#484):
-- bounded (limits clamped, not refused), leased, retryable. A fresh
-- single-use token is minted for each claim and returned once, raw, for the
-- email link; only its digest is stored. Demo rows are returned with is_demo
-- so the mailer never sends them to a real provider.
create function public.claim_adoption_activation_deliveries(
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
    v_expires := coalesce(v_row.act_expires, clock_timestamp() + private.cl07_invitation_ttl());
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

-- Sent / failed marker, same arguments and outcome vocabulary as J1's
-- complete_adoption_verification_outreach (#484). Returns sent |
-- retry_scheduled | delivery_failed | state_changed | stale_lease. An error
-- code is kept only if it matches ^[a-z0-9_]{1,40}$, else transport_failed.
-- A failure revokes that attempt's token and releases the lease; after five
-- attempts the delivery is failed and the shelter may queue it again.
create function public.complete_adoption_activation_delivery(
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
          expires_at = coalesce(a.expires_at, (select t.expires_at from private.secure_tokens t where t.id = v_d.token_id))
      where a.id = v_d.activation_id;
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

-------------------------------------------------------------------------------
-- 8. Expiry and retention (service role or platform administrator)
-------------------------------------------------------------------------------
-- Invitations past their expiry become expired. Unaccepted activations
-- (staged, declined, expired, withdrawn, conflict, or invited but never
-- delivered) older than 90 days are purged: contact data and microchip
-- cleared, status purged. Accepted activations keep their provenance; their
-- contact data is cleared 90 days after acceptance.
create function public.purge_adoption_activations()
returns table(expired_count integer, purged_count integer, contact_cleared_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_expired integer := 0;
  v_purged integer := 0;
  v_cleared integer := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user <> 'service_role'
     and not coalesce(private.is_platform_admin(), false) then
    raise exception 'Service role or administrator authority is required' using errcode = '42501';
  end if;

  for v_id in
    select a.id from private.adoption_activations a
    where a.status = 'invited' and a.expires_at <= now()
    for update skip locked
  loop
    perform private.cl07_expire(v_id);
    v_expired := v_expired + 1;
  end loop;

  for v_id in
    select a.id from private.adoption_activations a
    where (a.status in ('staged', 'declined', 'expired', 'withdrawn', 'conflict')
           or (a.status = 'invited' and a.expires_at is null))
      and a.created_at <= now() - private.cl07_retention()
    for update skip locked
  loop
    update private.adoption_activations a
    set status = 'purged', purged_at = clock_timestamp(), contact_cleared_at = clock_timestamp(),
        adopter_email = null, adopter_name = null, responder_account_email = null, microchip_number = null,
        conflict_reason = null
    where a.id = v_id;
    perform private.cl07_close_tokens(v_id);
    perform private.cl07_audit(null, 'adoption_activation.purged', v_id, 'success', '{}'::jsonb);
    v_purged := v_purged + 1;
  end loop;

  update private.adoption_activations a
  set adopter_email = null, adopter_name = null, responder_account_email = null, microchip_number = null,
      contact_cleared_at = clock_timestamp()
  where a.status = 'accepted' and a.accepted_at <= now() - private.cl07_retention() and a.contact_cleared_at is null;
  get diagnostics v_cleared = row_count;

  return query select v_expired, v_purged, v_cleared;
end $$;

-------------------------------------------------------------------------------
-- 9. Grants
-------------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'private.cl07_invitation_ttl()', 'private.cl07_retention()', 'private.cl07_max_delivery_attempts()',
    'private.cl07_is_shelter_member(uuid, uuid)', 'private.cl07_token_digest(text)',
    'private.cl07_normalize_chip(text)', 'private.cl07_external_id(uuid, text)',
    'private.cl07_audit(uuid, text, uuid, text, jsonb)', 'private.cl07_close_tokens(uuid, uuid)',
    'private.cl07_expire(uuid)', 'private.cl07_parse(jsonb)',
    'public.record_adoption_activation(uuid, jsonb)', 'public.send_adoption_activation(uuid)',
    'public.withdraw_adoption_activation(uuid, text)', 'public.list_adoption_activations(uuid, text)',
    'public.preview_adoption_activation(text)', 'public.accept_adoption_activation(text, uuid)',
    'public.decline_adoption_activation(text)',
    'public.claim_adoption_activation_deliveries(integer, integer)',
    'public.complete_adoption_activation_delivery(uuid, uuid, boolean, text)',
    'public.purge_adoption_activations()']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

grant execute on function public.record_adoption_activation(uuid, jsonb) to authenticated;
grant execute on function public.send_adoption_activation(uuid) to authenticated;
grant execute on function public.withdraw_adoption_activation(uuid, text) to authenticated;
grant execute on function public.list_adoption_activations(uuid, text) to authenticated;
grant execute on function public.preview_adoption_activation(text) to authenticated;
grant execute on function public.accept_adoption_activation(text, uuid) to authenticated;
grant execute on function public.decline_adoption_activation(text) to authenticated;
grant execute on function public.purge_adoption_activations() to authenticated, service_role;
grant execute on function public.claim_adoption_activation_deliveries(integer, integer) to service_role;
grant execute on function public.complete_adoption_activation_delivery(uuid, uuid, boolean, text) to service_role;

comment on function public.claim_adoption_activation_deliveries(integer, integer) is
  'Service-role-only claim for CL-07 invitation and reminder emails. Leased, bounded, retryable. Returns the adopter''s email and a raw single-use token once; only the digest is stored.';
comment on function public.complete_adoption_activation_delivery(uuid, uuid, boolean, text) is
  'Service-role-only sent/failed marker for a claimed CL-07 delivery (same shape as complete_adoption_verification_outreach). Returns the outcome; a failure keeps only a safe error code and revokes that attempt''s token.';

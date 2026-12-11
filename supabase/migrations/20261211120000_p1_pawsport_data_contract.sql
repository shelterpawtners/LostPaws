-- PawsPort P1 (#558): the data contract behind the approved PawsPort design
-- (#398 comment 7622504858). Owner decisions 1-4: #558 comment 7629146501;
-- P1 authorization: #558 comment 7629333180. `integration` only; production,
-- `main` and live data stay owner-gated. Contract: docs/data/PAWSPORT-P1.md.
--
--   1. pet_profile_details        Guardian-entered traits and care, plus the
--                                 pet's city, state and ZIP (decisions 1, 4).
--   2. guardian_pet_preferences   one Guardian's own choices for one pet.
--      guardian_private_details   street address and emergency contact: human
--                                 data, on the Guardian's side, never pet data.
--   3. pawsport_certificates      one hard-to-guess code per verified adoption,
--                                 a private QR image path, revoke by an
--                                 administrator or the issuing shelter only
--                                 (decision 2). Public verify returns four
--                                 fields and nothing about the Guardian.
--   4. Visit log                  Guardian-entered visits, vaccinations and
--                                 care with next-due dates (decision 3), on
--                                 the slice C clinical shape and provenance.
--   5. offer_claims.claim_code    a readable, non-secret stamp code (P4 route).
--      The redemption code stays a digest and is never read here.
--   6. pawsport_view(pet)         one authorized read shaped like PetRecord.
--
-- Privacy: everything new is private by default. Reads are the pet's active
-- Guardians (primary and co-Guardians) and platform administrators; a
-- Guardian's preferences and private details are theirs alone. Former
-- Guardians, businesses, shelters (except to see and revoke the certificates
-- they issued) and anonymous callers get nothing. No client table writes:
-- every write is an RPC below.

-------------------------------------------------------------------------------
-- 0. Shared helpers
-------------------------------------------------------------------------------
-- Random characters from the D5 alphabet (no 0/O, 1/I/L), without modulo bias.
create function private.p1_random_code(p_length integer) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet text := private.d5_redeem_alphabet();
  v_n integer := length(v_alphabet);
  v_limit integer := 256 - (256 % length(v_alphabet));
  v_bytes bytea;
  v_byte integer;
  v_code text := '';
  i integer;
begin
  while length(v_code) < p_length loop
    v_bytes := extensions.gen_random_bytes(32);
    for i in 0 .. 31 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < v_limit and length(v_code) < p_length then
        v_code := v_code || substr(v_alphabet, (v_byte % v_n) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end $$;
revoke all on function private.p1_random_code(integer) from public, anon, authenticated;

-- A trimmed text value from a jsonb object, blank as null, length-checked.
create function private.p1_text(p_value jsonb, p_key text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if p_value is null or not (p_value ? p_key) or jsonb_typeof(p_value -> p_key) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value -> p_key) <> 'string' then
    raise exception '% must be text', p_key using errcode = '22023';
  end if;
  v := nullif(btrim(p_value ->> p_key), '');
  if v is not null and char_length(v) > p_max then
    raise exception '% is too long (at most % characters)', p_key, p_max using errcode = '22023';
  end if;
  return v;
end $$;
revoke all on function private.p1_text(jsonb, text, integer) from public, anon, authenticated;

create function private.p1_bool(p_value jsonb, p_key text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or not (p_value ? p_key) or jsonb_typeof(p_value -> p_key) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value -> p_key) <> 'boolean' then
    raise exception '% must be true, false or null', p_key using errcode = '22023';
  end if;
  return (p_value ->> p_key)::boolean;
end $$;
revoke all on function private.p1_bool(jsonb, text) from public, anon, authenticated;

create function private.p1_date(p_value jsonb, p_key text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or not (p_value ? p_key) or jsonb_typeof(p_value -> p_key) = 'null' then
    return null;
  end if;
  begin
    return (p_value ->> p_key)::date;
  exception when others then
    raise exception '% must be a date (YYYY-MM-DD)', p_key using errcode = '22023';
  end;
end $$;
revoke all on function private.p1_date(jsonb, text) from public, anon, authenticated;

-- Refuses keys outside the allowed list (22023), so typos are not ignored.
create function private.p1_only_keys(p_value jsonb, p_allowed text[]) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_bad text;
begin
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    raise exception 'Expected a JSON object' using errcode = '22023';
  end if;
  select k into v_bad from jsonb_object_keys(p_value) k where k <> all (p_allowed) limit 1;
  if v_bad is not null then
    raise exception 'Unknown field: %', v_bad using errcode = '22023';
  end if;
end $$;
revoke all on function private.p1_only_keys(jsonb, text[]) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 1. Pet profile details (decisions 1 and 4)
-------------------------------------------------------------------------------
-- One row per pet. Guardian-entered, private. City, state and ZIP are the
-- pet's home area; the street stays on the Guardian's side (section 2).
create table public.pet_profile_details (
  pet_id uuid primary key references public.pets(id) on delete cascade,
  coat text check (coat is null or char_length(coat) <= 120),
  eye_colour text check (eye_colour is null or char_length(eye_colour) <= 60),
  good_with_dogs boolean,
  good_with_cats boolean,
  good_with_children boolean,
  tricks text check (tricks is null or char_length(tricks) <= 500),
  fears_triggers text check (fears_triggers is null or char_length(fears_triggers) <= 500),
  feeding text check (feeding is null or char_length(feeding) <= 500),
  exercise text check (exercise is null or char_length(exercise) <= 500),
  house_trained boolean,
  crate_trained boolean,
  sitter_notes text check (sitter_notes is null or char_length(sitter_notes) <= 2000),
  city text check (city is null or char_length(city) <= 120),
  state_province text check (state_province is null or char_length(state_province) <= 80),
  postal_code text check (postal_code is null or postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$'),
  revision integer not null default 0 check (revision >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pet_profile_details_updated_by_idx on public.pet_profile_details(updated_by) where updated_by is not null;

alter table public.pet_profile_details enable row level security;
create policy pet_profile_details_guardian_read on public.pet_profile_details for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or (select private.is_platform_admin()));
revoke all on table public.pet_profile_details from public, anon, authenticated, service_role;
grant select on table public.pet_profile_details to authenticated, service_role;

-- Partial save: only the keys sent change. Primary Guardian only (the
-- existing Passport edit rule). Stale p_expected_revision: 40001.
create function public.save_pet_profile_details(p_pet_id uuid, p_details jsonb, p_expected_revision integer default null)
returns table(revision integer, updated_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.pet_profile_details;
  d jsonb := p_details;
begin
  if v_uid is null or p_pet_id is null
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary']) then
    raise exception 'Only the pet''s primary Guardian can edit the PawsPort' using errcode = '42501';
  end if;
  perform private.p1_only_keys(d, array['coat', 'eye_colour', 'good_with_dogs', 'good_with_cats', 'good_with_children',
    'tricks', 'fears_triggers', 'feeding', 'exercise', 'house_trained', 'crate_trained', 'sitter_notes',
    'city', 'state_province', 'postal_code']);

  insert into public.pet_profile_details(pet_id) values (p_pet_id) on conflict (pet_id) do nothing;
  select p.* into v_row from public.pet_profile_details p where p.pet_id = p_pet_id for update;
  if p_expected_revision is not null and p_expected_revision <> v_row.revision then
    raise exception 'The PawsPort changed since it was read' using errcode = '40001';
  end if;

  update public.pet_profile_details p set
    coat = case when d ? 'coat' then private.p1_text(d, 'coat', 120) else p.coat end,
    eye_colour = case when d ? 'eye_colour' then private.p1_text(d, 'eye_colour', 60) else p.eye_colour end,
    good_with_dogs = case when d ? 'good_with_dogs' then private.p1_bool(d, 'good_with_dogs') else p.good_with_dogs end,
    good_with_cats = case when d ? 'good_with_cats' then private.p1_bool(d, 'good_with_cats') else p.good_with_cats end,
    good_with_children = case when d ? 'good_with_children' then private.p1_bool(d, 'good_with_children') else p.good_with_children end,
    tricks = case when d ? 'tricks' then private.p1_text(d, 'tricks', 500) else p.tricks end,
    fears_triggers = case when d ? 'fears_triggers' then private.p1_text(d, 'fears_triggers', 500) else p.fears_triggers end,
    feeding = case when d ? 'feeding' then private.p1_text(d, 'feeding', 500) else p.feeding end,
    exercise = case when d ? 'exercise' then private.p1_text(d, 'exercise', 500) else p.exercise end,
    house_trained = case when d ? 'house_trained' then private.p1_bool(d, 'house_trained') else p.house_trained end,
    crate_trained = case when d ? 'crate_trained' then private.p1_bool(d, 'crate_trained') else p.crate_trained end,
    sitter_notes = case when d ? 'sitter_notes' then private.p1_text(d, 'sitter_notes', 2000) else p.sitter_notes end,
    city = case when d ? 'city' then private.p1_text(d, 'city', 120) else p.city end,
    state_province = case when d ? 'state_province' then private.p1_text(d, 'state_province', 80) else p.state_province end,
    postal_code = case when d ? 'postal_code' then private.p1_text(d, 'postal_code', 10) else p.postal_code end,
    revision = p.revision + 1,
    updated_by = v_uid,
    updated_at = now()
  where p.pet_id = p_pet_id
  returning p.* into v_row;

  return query select v_row.revision, v_row.updated_at;
end $$;
revoke all on function public.save_pet_profile_details(uuid, jsonb, integer) from public, anon;
grant execute on function public.save_pet_profile_details(uuid, jsonb, integer) to authenticated;

-------------------------------------------------------------------------------
-- 2. Guardian-side data: preferences per pet, and private details
-------------------------------------------------------------------------------
create table public.guardian_pet_preferences (
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  pet_id uuid not null references public.pets(id) on delete cascade,
  contact_method text not null default 'platform_messages'
    check (contact_method in ('platform_messages', 'email', 'phone', 'none')),
  -- Intent only: nothing is shared with anyone because of this value.
  sharing_preference text not null default 'private' check (sharing_preference in ('private', 'ask_me_first')),
  offer_interests text[] not null default '{}'
    check (cardinality(offer_interests) <= 20),
  event_invites text not null default 'off' check (event_invites in ('off', 'nearby', 'any')),
  rehoming_wish text check (rehoming_wish is null or char_length(rehoming_wish) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (guardian_id, pet_id)
);
create index guardian_pet_preferences_pet_idx on public.guardian_pet_preferences(pet_id);

create table public.guardian_private_details (
  guardian_id uuid primary key references public.profiles(id) on delete cascade,
  street_address_1 text check (street_address_1 is null or char_length(street_address_1) <= 200),
  street_address_2 text check (street_address_2 is null or char_length(street_address_2) <= 200),
  emergency_contact_name text check (emergency_contact_name is null or char_length(emergency_contact_name) <= 160),
  emergency_contact_phone text check (emergency_contact_phone is null or char_length(emergency_contact_phone) <= 40),
  emergency_contact_relationship text check (emergency_contact_relationship is null or char_length(emergency_contact_relationship) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.guardian_pet_preferences enable row level security;
alter table public.guardian_private_details enable row level security;
-- A Guardian's own rows only. No administrator, co-Guardian or shelter read.
create policy guardian_pet_preferences_own_read on public.guardian_pet_preferences for select to authenticated
  using (guardian_id = (select auth.uid()));
create policy guardian_private_details_own_read on public.guardian_private_details for select to authenticated
  using (guardian_id = (select auth.uid()));
revoke all on table public.guardian_pet_preferences, public.guardian_private_details
  from public, anon, authenticated, service_role;
grant select on table public.guardian_pet_preferences, public.guardian_private_details to authenticated, service_role;

-- Partial save of the caller's own preferences for a pet they actively guard.
create function public.save_guardian_pet_preferences(p_pet_id uuid, p_preferences jsonb)
returns table(updated_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  d jsonb := p_preferences;
  v_interests text[];
  v_row public.guardian_pet_preferences;
begin
  if v_uid is null or p_pet_id is null
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Only the pet''s Guardians can set preferences' using errcode = '42501';
  end if;
  perform private.p1_only_keys(d, array['contact_method', 'sharing_preference', 'offer_interests', 'event_invites', 'rehoming_wish']);
  if d ? 'offer_interests' then
    if jsonb_typeof(d -> 'offer_interests') <> 'array' then
      raise exception 'offer_interests must be a list of text' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct btrim(x)) filter (where btrim(x) <> ''), '{}') into v_interests
    from jsonb_array_elements_text(d -> 'offer_interests') x;
    if exists (select 1 from unnest(v_interests) x where char_length(x) > 60) then
      raise exception 'Each offer interest is at most 60 characters' using errcode = '22023';
    end if;
  end if;

  insert into public.guardian_pet_preferences(guardian_id, pet_id) values (v_uid, p_pet_id)
  on conflict (guardian_id, pet_id) do nothing;
  update public.guardian_pet_preferences g set
    contact_method = case when d ? 'contact_method' then coalesce(private.p1_text(d, 'contact_method', 40), 'platform_messages') else g.contact_method end,
    sharing_preference = case when d ? 'sharing_preference' then coalesce(private.p1_text(d, 'sharing_preference', 40), 'private') else g.sharing_preference end,
    offer_interests = case when d ? 'offer_interests' then v_interests else g.offer_interests end,
    event_invites = case when d ? 'event_invites' then coalesce(private.p1_text(d, 'event_invites', 40), 'off') else g.event_invites end,
    rehoming_wish = case when d ? 'rehoming_wish' then private.p1_text(d, 'rehoming_wish', 1000) else g.rehoming_wish end,
    updated_at = now()
  where g.guardian_id = v_uid and g.pet_id = p_pet_id
  returning g.* into v_row;
  return query select v_row.updated_at;
end $$;
revoke all on function public.save_guardian_pet_preferences(uuid, jsonb) from public, anon;
grant execute on function public.save_guardian_pet_preferences(uuid, jsonb) to authenticated;

-- Partial save of the caller's own street address and emergency contact.
create function public.save_guardian_private_details(p_details jsonb)
returns table(updated_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  d jsonb := p_details;
  v_row public.guardian_private_details;
begin
  if v_uid is null then
    raise exception 'Sign in to save your details' using errcode = '42501';
  end if;
  perform private.p1_only_keys(d, array['street_address_1', 'street_address_2', 'emergency_contact_name',
    'emergency_contact_phone', 'emergency_contact_relationship']);
  insert into public.guardian_private_details(guardian_id) values (v_uid) on conflict (guardian_id) do nothing;
  update public.guardian_private_details g set
    street_address_1 = case when d ? 'street_address_1' then private.p1_text(d, 'street_address_1', 200) else g.street_address_1 end,
    street_address_2 = case when d ? 'street_address_2' then private.p1_text(d, 'street_address_2', 200) else g.street_address_2 end,
    emergency_contact_name = case when d ? 'emergency_contact_name' then private.p1_text(d, 'emergency_contact_name', 160) else g.emergency_contact_name end,
    emergency_contact_phone = case when d ? 'emergency_contact_phone' then private.p1_text(d, 'emergency_contact_phone', 40) else g.emergency_contact_phone end,
    emergency_contact_relationship = case when d ? 'emergency_contact_relationship' then private.p1_text(d, 'emergency_contact_relationship', 80) else g.emergency_contact_relationship end,
    updated_at = now()
  where g.guardian_id = v_uid
  returning g.* into v_row;
  return query select v_row.updated_at;
end $$;
revoke all on function public.save_guardian_private_details(jsonb) from public, anon;
grant execute on function public.save_guardian_private_details(jsonb) to authenticated;

-------------------------------------------------------------------------------
-- 3. Shelter Certified PawsPort certificates (decision 2)
-------------------------------------------------------------------------------
-- `SC-XXXX-XXXX`: 8 characters from a 31-character alphabet (about 8.5e11
-- codes). Created by the server once per verified adoption record.
create function private.p1_new_certificate_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_code text;
begin
  loop
    v_code := private.p1_random_code(8);
    v_code := 'SC-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
    exit when not exists (select 1 from public.pawsport_certificates c where c.certificate_code = v_code);
  end loop;
  return v_code;
end $$;

create table public.pawsport_certificates (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  adoption_record_id uuid not null unique references public.pet_adoption_records(id) on delete cascade,
  certificate_code text not null unique check (certificate_code ~ '^SC-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$'),
  shelter_organization_id uuid references public.organizations(id) on delete set null,
  shelter_name text not null check (btrim(shelter_name) <> '' and char_length(shelter_name) <= 200),
  issued_at timestamptz not null default now(),
  -- Object path in the private `pawsport-certificates` bucket:
  -- `<pet_id>/<certificate_id>.png`. Written by the server (P1b), never a client.
  qr_image_path text check (qr_image_path is null or char_length(qr_image_path) <= 300),
  status text not null default 'active' check (status in ('active', 'revoked')),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 1000),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check ((status = 'revoked') = (revoked_at is not null))
);
create index pawsport_certificates_pet_idx on public.pawsport_certificates(pet_id);
create index pawsport_certificates_shelter_idx on public.pawsport_certificates(shelter_organization_id) where shelter_organization_id is not null;
create index pawsport_certificates_revoked_by_idx on public.pawsport_certificates(revoked_by) where revoked_by is not null;
revoke all on function private.p1_new_certificate_code() from public, anon, authenticated;

-- "Shelter" for a certificate: an owner or administrator of the issuing
-- organization, which is an active, verified shelter or rescue.
create function private.p1_is_issuing_shelter_member(p_org uuid, p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_org is not null and p_uid is not null and exists (
    select 1 from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = p_org and o.organization_type_code in ('shelter', 'rescue')
      and o.status = 'active' and o.verified_at is not null
      and m.user_id = p_uid and m.status = 'active' and m.role in ('owner', 'administrator'))
$$;
revoke all on function private.p1_is_issuing_shelter_member(uuid, uuid) from public, anon;
grant execute on function private.p1_is_issuing_shelter_member(uuid, uuid) to authenticated;

alter table public.pawsport_certificates enable row level security;
create policy pawsport_certificates_read on public.pawsport_certificates for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary', 'co_guardian'])
         or (select private.is_platform_admin())
         or private.p1_is_issuing_shelter_member(shelter_organization_id, (select auth.uid())));
-- No client writes of any kind: Guardians cannot edit, revoke or remove.
revoke all on table public.pawsport_certificates from public, anon, authenticated, service_role;
grant select on table public.pawsport_certificates to authenticated, service_role;
grant update (qr_image_path) on table public.pawsport_certificates to service_role;

-- Issue once when an adoption record is (or becomes) verified.
create function private.p1_issue_certificate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.record_status = 'verified' then
    insert into public.pawsport_certificates(pet_id, adoption_record_id, certificate_code, shelter_organization_id,
                                             shelter_name, issued_at, is_demo)
    values (new.pet_id, new.id, private.p1_new_certificate_code(), new.shelter_organization_id,
            new.shelter_name, new.verified_at, new.is_demo)
    on conflict (adoption_record_id) do nothing;
  end if;
  return null;
end $$;
revoke all on function private.p1_issue_certificate() from public, anon, authenticated;
create trigger pet_adoption_records_issue_certificate
  after insert or update of record_status on public.pet_adoption_records
  for each row execute function private.p1_issue_certificate();

-- Backfill: adoptions verified before P1.
insert into public.pawsport_certificates(pet_id, adoption_record_id, certificate_code, shelter_organization_id,
                                         shelter_name, issued_at, is_demo)
select r.pet_id, r.id, private.p1_new_certificate_code(), r.shelter_organization_id, r.shelter_name, r.verified_at, r.is_demo
from public.pet_adoption_records r
where r.record_status = 'verified'
on conflict (adoption_record_id) do nothing;

-- Revoke: platform administrators, or the issuing shelter. Reason required.
-- Revoking twice returns changed = false. There is no un-revoke for clients.
create function public.revoke_pawsport_certificate(p_certificate_id uuid, p_reason text)
returns table(status text, revoked_at timestamptz, changed boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_cert public.pawsport_certificates;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select c.* into v_cert from public.pawsport_certificates c where c.id = p_certificate_id for update;
  if v_uid is null or v_cert.id is null
     or not (private.is_platform_admin() or private.p1_is_issuing_shelter_member(v_cert.shelter_organization_id, v_uid)) then
    raise exception 'Only an administrator or the issuing shelter can revoke this certificate' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) > 1000 then
    raise exception 'A reason (up to 1000 characters) is required' using errcode = '22023';
  end if;
  if v_cert.status = 'revoked' then
    return query select v_cert.status, v_cert.revoked_at, false;
    return;
  end if;
  update public.pawsport_certificates c
  set status = 'revoked', revoked_at = now(), revoked_by = v_uid, revoke_reason = v_reason
  where c.id = p_certificate_id
  returning c.* into v_cert;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'pawsport_certificate_revoked', 'pawsport_certificate', v_cert.id, 'success',
          jsonb_build_object('pet_id', v_cert.pet_id, 'by_admin', private.is_platform_admin()));
  return query select v_cert.status, v_cert.revoked_at, true;
end $$;
revoke all on function public.revoke_pawsport_certificate(uuid, text) from public, anon;
grant execute on function public.revoke_pawsport_certificate(uuid, text) to authenticated;

-- Public verification (what the QR opens). One row, always the same four
-- fields: certified, shelter name, issue date, revoked. A wrong, malformed or
-- demo code answers certified = false with nulls. A certificate is revoked
-- when it was revoked or its adoption record no longer stands.
create function public.verify_pawsport_certificate(p_code text)
returns table(certified boolean, shelter_name text, issued_on date, revoked boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_norm text := upper(regexp_replace(coalesce(left(p_code, 40), ''), '[^A-Za-z0-9]', '', 'g'));
  v_code text;
  v_cert public.pawsport_certificates;
  v_revoked boolean;
begin
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    v_code := 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4);
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = v_code and not c.is_demo;
  end if;
  if v_cert.id is null then
    return query select false, null::text, null::date, null::boolean;
    return;
  end if;
  v_revoked := v_cert.status = 'revoked' or not exists (
    select 1 from public.pet_adoption_records r where r.id = v_cert.adoption_record_id and r.record_status = 'verified');
  return query select not v_revoked, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date, v_revoked;
end $$;
revoke all on function public.verify_pawsport_certificate(text) from public;
grant execute on function public.verify_pawsport_certificate(text) to anon, authenticated;

-- Private bucket for the QR images. Clients only read (the pet's active
-- Guardians and administrators); the server writes.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('pawsport-certificates', 'pawsport-certificates', false, 262144, array['image/png'])
on conflict (id) do nothing;
create policy pawsport_certificates_qr_read on storage.objects for select to authenticated
  using (bucket_id = 'pawsport-certificates'
         and ((select private.is_platform_admin())
              or exists (select 1 from public.pawsport_certificates c
                         where c.qr_image_path = name
                           and private.is_active_guardian(c.pet_id, (select auth.uid()), array['primary', 'co_guardian']))));

-------------------------------------------------------------------------------
-- 4. Visit log (decision 3): Guardian-entered visits on the slice C shape
-------------------------------------------------------------------------------
-- Slice C's clinical tables were left out of the R2-R4 release merges and are
-- not on `integration`. P1 restores the three the visit log needs, with the
-- slice C authorship, source, provenance, verification and status columns.
-- Columns that pointed at the unrestored staging and practitioner tables
-- (import_batch_id, practitioner_id) come back with those tables. A visit can
-- name its practice as text (practice_name) or as a veterinary organization.
create table public.pet_clinical_encounters (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_kind text not null default 'visit' check (encounter_kind in ('visit', 'emergency', 'surgery', 'telehealth', 'other')),
  encounter_on date not null,
  practice_name text check (practice_name is null or char_length(practice_name) <= 200),
  reason text check (reason is null or char_length(reason) <= 500),
  summary text check (summary is null or char_length(summary) <= 4000),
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
  unique (id, pet_id)
);

create table public.pet_vaccinations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  vaccine_name text not null check (char_length(btrim(vaccine_name)) between 1 and 160),
  vaccine_code text check (vaccine_code is null or char_length(vaccine_code) <= 80),
  administered_on date not null,
  -- The next dose is due on this date (the vaccination's validity ends).
  expires_on date,
  lot_number text check (lot_number is null or char_length(lot_number) <= 80),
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
  check (expires_on is null or expires_on >= administered_on)
);

-- What was done, and what is due next. performed_on is the visit date; for a
-- follow-up that was only scheduled (recheck), it is the date it was set.
create table public.pet_care_records (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  encounter_id uuid,
  care_kind text not null check (care_kind in ('checkup', 'recheck', 'dental', 'parasite_prevention', 'grooming',
                                               'spay_neuter', 'microchip', 'lab_work', 'other')),
  performed_on date not null,
  description text check (description is null or char_length(description) <= 2000),
  next_due_on date,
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
  check (next_due_on is null or next_due_on >= performed_on)
);

-- Shared indexes and shape checks (as slice C).
do $clinical$
declare
  v_table text;
begin
  foreach v_table in array array['pet_clinical_encounters', 'pet_vaccinations', 'pet_care_records'] loop
    execute format('create index %I on public.%I(pet_id)', v_table || '_pet_idx', v_table);
    execute format('create index %I on public.%I(author_profile_id) where author_profile_id is not null', v_table || '_author_idx', v_table);
    execute format('create index %I on public.%I(source_system_id) where source_system_id is not null', v_table || '_source_idx', v_table);
    execute format('create index %I on public.%I(provenance_code)', v_table || '_provenance_idx', v_table);
    execute format('alter table public.%I add constraint %I check ((source_kind = ''import'') = (source_system_id is not null))',
                   v_table, v_table || '_source_shape');
    execute format('alter table public.%I add constraint %I check (source_kind <> ''guardian_entered'' or author_kind = ''guardian'')',
                   v_table, v_table || '_guardian_entry_shape');
    execute format('alter table public.%I enable row level security', v_table);
    -- The pet's active Guardians and platform administrators (#355 CLAUDE-12).
    execute format('create policy %I on public.%I for select to authenticated using (
                      private.is_active_guardian(pet_id, (select auth.uid()), array[''primary'', ''co_guardian''])
                      or (select private.is_platform_admin()))', v_table || '_guardian_read', v_table);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', v_table);
    execute format('grant select on table public.%I to authenticated, service_role', v_table);
  end loop;
  foreach v_table in array array['pet_vaccinations', 'pet_care_records'] loop
    execute format('create index %I on public.%I(encounter_id, pet_id) where encounter_id is not null', v_table || '_encounter_idx', v_table);
  end loop;
  foreach v_table in array array['pet_clinical_encounters', 'pet_vaccinations'] loop
    execute format('create index %I on public.%I(veterinary_organization_id) where veterinary_organization_id is not null', v_table || '_practice_idx', v_table);
  end loop;
end
$clinical$;

-- A veterinary_organization_id must name a veterinary practice.
create function private.p1_guard_veterinary_organization() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.veterinary_organization_id is not null and not exists (
       select 1 from public.organizations o where o.id = new.veterinary_organization_id
         and o.organization_type_code = 'veterinary_provider') then
    raise exception 'A veterinary record names a veterinary practice' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.p1_guard_veterinary_organization() from public, anon, authenticated;
create trigger pet_clinical_encounters_practice before insert or update of veterinary_organization_id on public.pet_clinical_encounters
  for each row execute function private.p1_guard_veterinary_organization();
create trigger pet_vaccinations_practice before insert or update of veterinary_organization_id on public.pet_vaccinations
  for each row execute function private.p1_guard_veterinary_organization();

-- Guardian manual entry: one visit with its vaccinations and care items, in
-- one transaction. Any active Guardian (primary or co-Guardian). Everything is
-- recorded as Guardian-entered and unverified; nothing here attests anything.
create function public.save_pet_visit(p_pet_id uuid, p_visit jsonb)
returns table(visit_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pet public.pets;
  v_id uuid;
  v_on date;
  v_kind text;
  v_item jsonb;
  v_given date;
begin
  select p.* into v_pet from public.pets p where p.id = p_pet_id;
  if v_uid is null or v_pet.id is null
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Only the pet''s Guardians can add visits' using errcode = '42501';
  end if;
  perform private.p1_only_keys(p_visit, array['visit_on', 'visit_kind', 'practice_name', 'reason', 'summary', 'vaccinations', 'care']);
  v_on := private.p1_date(p_visit, 'visit_on');
  if v_on is null or v_on > current_date + 1 then
    raise exception 'visit_on is required and cannot be in the future' using errcode = '22023';
  end if;
  v_kind := coalesce(private.p1_text(p_visit, 'visit_kind', 20), 'visit');
  if v_kind not in ('visit', 'emergency', 'surgery', 'telehealth', 'other') then
    raise exception 'visit_kind must be visit, emergency, surgery, telehealth or other' using errcode = '22023';
  end if;
  if (p_visit ? 'vaccinations' and jsonb_typeof(p_visit -> 'vaccinations') <> 'array')
     or (p_visit ? 'care' and jsonb_typeof(p_visit -> 'care') <> 'array')
     or jsonb_array_length(coalesce(p_visit -> 'vaccinations', '[]')) > 20
     or jsonb_array_length(coalesce(p_visit -> 'care', '[]')) > 20 then
    raise exception 'vaccinations and care are lists of at most 20 items' using errcode = '22023';
  end if;

  insert into public.pet_clinical_encounters(pet_id, encounter_kind, encounter_on, practice_name, reason, summary,
    author_kind, author_profile_id, source_kind, provenance_code, is_demo)
  values (p_pet_id, v_kind, v_on, private.p1_text(p_visit, 'practice_name', 200), private.p1_text(p_visit, 'reason', 500),
    private.p1_text(p_visit, 'summary', 4000), 'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo)
  returning id into v_id;

  for v_item in select x from jsonb_array_elements(coalesce(p_visit -> 'vaccinations', '[]')) x loop
    perform private.p1_only_keys(v_item, array['name', 'given_on', 'next_due_on']);
    if private.p1_text(v_item, 'name', 160) is null then
      raise exception 'Each vaccination needs a name' using errcode = '22023';
    end if;
    v_given := coalesce(private.p1_date(v_item, 'given_on'), v_on);
    insert into public.pet_vaccinations(pet_id, encounter_id, vaccine_name, administered_on, expires_on,
      author_kind, author_profile_id, source_kind, provenance_code, is_demo)
    values (p_pet_id, v_id, private.p1_text(v_item, 'name', 160), v_given, private.p1_date(v_item, 'next_due_on'),
      'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo);
  end loop;

  for v_item in select x from jsonb_array_elements(coalesce(p_visit -> 'care', '[]')) x loop
    perform private.p1_only_keys(v_item, array['kind', 'description', 'next_due_on']);
    insert into public.pet_care_records(pet_id, encounter_id, care_kind, performed_on, description, next_due_on,
      author_kind, author_profile_id, source_kind, provenance_code, is_demo)
    values (p_pet_id, v_id, coalesce(private.p1_text(v_item, 'kind', 40), 'other'), v_on,
      private.p1_text(v_item, 'description', 2000), private.p1_date(v_item, 'next_due_on'),
      'guardian', v_uid, 'guardian_entered', 'guardian_entered', v_pet.is_demo);
  end loop;

  return query select v_id;
end $$;
revoke all on function public.save_pet_visit(uuid, jsonb) from public, anon;
grant execute on function public.save_pet_visit(uuid, jsonb) to authenticated;

-- Corrections are append-oriented: a visit entered by mistake is marked
-- entered_in_error with its items, never deleted. Its author while still an
-- active Guardian, the pet's primary Guardian, or an administrator.
create function public.mark_pet_visit_entered_in_error(p_visit_id uuid)
returns table(record_status text, changed boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_enc public.pet_clinical_encounters;
begin
  select e.* into v_enc from public.pet_clinical_encounters e where e.id = p_visit_id for update;
  if v_uid is null or v_enc.id is null or not (
       private.is_platform_admin()
       or private.is_active_guardian(v_enc.pet_id, v_uid, array['primary'])
       or (v_enc.author_profile_id = v_uid and private.is_active_guardian(v_enc.pet_id, v_uid, array['co_guardian']))) then
    raise exception 'Only the visit''s author, the primary Guardian or an administrator can change this visit' using errcode = '42501';
  end if;
  if v_enc.record_status = 'entered_in_error' then
    return query select v_enc.record_status, false;
    return;
  end if;
  update public.pet_clinical_encounters e set record_status = 'entered_in_error', updated_at = now() where e.id = p_visit_id;
  update public.pet_vaccinations v set record_status = 'entered_in_error', updated_at = now()
    where v.encounter_id = p_visit_id and v.record_status = 'active';
  update public.pet_care_records c set record_status = 'entered_in_error', updated_at = now()
    where c.encounter_id = p_visit_id and c.record_status = 'active';
  return query select 'entered_in_error'::text, true;
end $$;
revoke all on function public.mark_pet_visit_entered_in_error(uuid) from public, anon;
grant execute on function public.mark_pet_visit_entered_in_error(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 5. A readable, non-secret claim code for every offer stamp (P4 route)
-------------------------------------------------------------------------------
-- `SPX-XXXX-XXX`. Not the redemption code (that one is a digest, shown once).
create function private.p1_new_claim_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_code text;
begin
  loop
    v_code := private.p1_random_code(7);
    v_code := 'SPX-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 3);
    exit when not exists (select 1 from public.offer_claims c where c.claim_code = v_code);
  end loop;
  return v_code;
end $$;
revoke all on function private.p1_new_claim_code() from public, anon, authenticated;

alter table public.offer_claims add column claim_code text;
update public.offer_claims set claim_code = private.p1_new_claim_code() where claim_code is null;

create function private.p1_set_claim_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.claim_code := private.p1_new_claim_code();
  return new;
end $$;
revoke all on function private.p1_set_claim_code() from public, anon, authenticated;
create trigger offer_claims_claim_code before insert on public.offer_claims
  for each row execute function private.p1_set_claim_code();
-- Server-owned and immutable.
create function private.p1_keep_claim_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.claim_code is distinct from old.claim_code then
    raise exception 'The claim code is set by the server' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.p1_keep_claim_code() from public, anon, authenticated;
create trigger offer_claims_claim_code_fixed before update of claim_code on public.offer_claims
  for each row execute function private.p1_keep_claim_code();

alter table public.offer_claims alter column claim_code set not null;
alter table public.offer_claims add constraint offer_claims_claim_code_key unique (claim_code);
alter table public.offer_claims add constraint offer_claims_claim_code_shape
  check (claim_code ~ '^SPX-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{3}$');

-------------------------------------------------------------------------------
-- 6. pawsport_view: one authorized read, shaped like the approved PetRecord
-------------------------------------------------------------------------------
-- Callers: the pet's active Guardians (primary and co-Guardians) and platform
-- administrators. Everyone else, including former Guardians, businesses,
-- shelters and anonymous callers: 42501 (one answer for "not yours" and "no
-- such pet"). Offers and events are the caller's own (P-PP2-1).
create function public.pawsport_view(p_pet_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pet public.pets;
  v_is_guardian boolean;
  v_g public.guardianships;
  v_details public.pet_profile_details;
  v_prefs public.guardian_pet_preferences;
  v_cert public.pawsport_certificates;
  v_rec public.pet_adoption_records;
  v_tier_basis text;
  v_tier_reason text;
  v_tier_hold timestamptz;
  v_chip public.pet_identifiers;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in to see this PawsPort' using errcode = '42501';
  end if;
  select p.* into v_pet from public.pets p where p.id = p_pet_id;
  v_is_guardian := v_pet.id is not null and private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']);
  if v_pet.id is null or not (v_is_guardian or private.is_platform_admin()) then
    raise exception 'PawsPort not found' using errcode = '42501';
  end if;

  -- Edition: the IF-05 E1 rule. Only a verified canonical adoption record
  -- (same demo flag as the pet) makes a Shelter Certified PawsPort.
  select r.* into v_rec from public.pet_adoption_records r
  where r.pet_id = p_pet_id and r.record_status = 'verified' and r.is_demo = v_pet.is_demo;
  if v_rec.id is not null then
    select c.* into v_cert from public.pawsport_certificates c where c.adoption_record_id = v_rec.id;
  end if;

  select d.* into v_details from public.pet_profile_details d where d.pet_id = p_pet_id;
  select i.* into v_chip from public.pet_identifiers i
  where i.pet_id = p_pet_id and i.identifier_type = 'microchip'
  order by (i.verification_status = 'verified') desc, i.created_at desc limit 1;

  if v_is_guardian then
    select g.* into v_g from public.guardianships g
    where g.pet_id = p_pet_id and g.guardian_id = v_uid and g.status = 'active' and g.ended_at is null
    order by g.started_at limit 1;
    select gp.* into v_prefs from public.guardian_pet_preferences gp where gp.pet_id = p_pet_id and gp.guardian_id = v_uid;
    select t.basis, t.reason, t.certified_hold_until into v_tier_basis, v_tier_reason, v_tier_hold
    from private.if05_certification(p_pet_id, v_uid, 'pets', v_pet.is_demo) t;
  end if;

  v_result := jsonb_build_object(
    'pet_id', v_pet.id,
    'edition', case when v_rec.id is not null then 'certified' else 'standard' end,
    'issued_on', (v_pet.created_at at time zone 'UTC')::date,
    'identity', jsonb_build_object(
      'name', v_pet.name, 'species', v_pet.species, 'breed', v_pet.breed, 'sex', v_pet.sex,
      'altered_status', v_pet.altered_status, 'birth_date', v_pet.birth_date,
      'approximate_birth_date', v_pet.approximate_birth_date,
      'weight_minor', v_pet.weight_minor, 'weight_unit', v_pet.weight_unit,
      'coat', v_details.coat, 'eye_colour', v_details.eye_colour,
      'photo_path', coalesce(v_pet.primary_photo_path, v_pet.photo_path),
      'life_status', v_pet.life_status, 'record_status', v_pet.record_status,
      'microchip', case when v_chip.id is null then null else jsonb_build_object(
        'last4', right(regexp_replace(v_chip.identifier_value, '[^A-Za-z0-9]', '', 'g'), 4),
        'verification_status', v_chip.verification_status) end),
    'certification', case when v_cert.id is null then null else jsonb_build_object(
      'certificate_id', v_cert.id, 'code', v_cert.certificate_code, 'issued_at', v_cert.issued_at,
      'shelter_name', v_cert.shelter_name, 'status', v_cert.status, 'qr_image_path', v_cert.qr_image_path,
      'adoption_date', v_rec.adoption_date) end,
    'certified_offers', case when v_is_guardian then jsonb_build_object(
      'eligible', v_tier_basis = 'adoption_record', 'reason', v_tier_reason,
      'certified_hold_until', v_tier_hold) end,
    'location', jsonb_build_object('city', v_details.city, 'state_province', v_details.state_province,
                                   'postal_code', v_details.postal_code),
    'care', jsonb_build_object(
      'good_with_dogs', v_details.good_with_dogs, 'good_with_cats', v_details.good_with_cats,
      'good_with_children', v_details.good_with_children, 'tricks', v_details.tricks,
      'fears_triggers', v_details.fears_triggers, 'feeding', v_details.feeding, 'exercise', v_details.exercise,
      'house_trained', v_details.house_trained, 'crate_trained', v_details.crate_trained,
      'sitter_notes', v_details.sitter_notes,
      'revision', coalesce(v_details.revision, 0), 'updated_at', v_details.updated_at),
    'guardian', case when v_is_guardian then jsonb_build_object(
      'relationship', v_g.relationship, 'since', v_g.started_at,
      'co_guardian_count', (select count(*) from public.guardianships g
                            where g.pet_id = p_pet_id and g.relationship = 'co_guardian'
                              and g.status = 'active' and g.ended_at is null),
      'preferences', jsonb_build_object(
        'contact_method', coalesce(v_prefs.contact_method, 'platform_messages'),
        'sharing_preference', coalesce(v_prefs.sharing_preference, 'private'),
        'offer_interests', to_jsonb(coalesce(v_prefs.offer_interests, '{}'::text[])),
        'event_invites', coalesce(v_prefs.event_invites, 'off'),
        'rehoming_wish', v_prefs.rehoming_wish),
      'emergency_contact_on_file', exists (select 1 from public.guardian_private_details pd
                                           where pd.guardian_id = v_uid and pd.emergency_contact_name is not null)) end,
    'journey', coalesce((
      select jsonb_agg(jsonb_build_object('at', j.at, 'kind', j.kind, 'type', j.type, 'source', j.source)
                       order by j.at, j.type)
      from (
        select e.event_at as at,
               case when e.organization_id is not null then 'shelter' else 'guardian' end as kind,
               e.event_type_code as type, coalesce(o.public_name, pt.label) as source
        from public.pet_lifecycle_events e
        left join public.organizations o on o.id = e.organization_id
        left join public.provenance_types pt on pt.code = e.provenance_code
        where e.pet_id = p_pet_id
        union all
        select r.verified_at, 'verified', case when r.record_status = 'verified' then 'adoption_verified' else 'adoption_revoked' end,
               r.shelter_name
        from public.pet_adoption_records r where r.pet_id = p_pet_id and r.is_demo = v_pet.is_demo
        union all
        select ge.occurred_at, 'guardian', ge.event_type, ge.actor_role
        from public.pet_guardian_events ge where ge.pet_id = p_pet_id
      ) j), '[]'::jsonb),
    'offers', jsonb_build_object(
      'summary', (select to_jsonb(s) from public.pawsport_offer_summary(p_pet_id) s),
      'claims', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'claim_id', h.claim_id, 'claim_code', c.claim_code, 'business_name', h.business_name,
                 'business_logo_path', h.business_logo_path, 'offer_title', h.offer_title, 'benefit', h.benefit,
                 'tier_applied', h.tier_applied, 'claimed_at', h.claimed_at, 'available_until', h.available_until,
                 'redeemed_at', h.redeemed_at, 'display_state', h.display_state, 'attribution', h.attribution)
               order by h.claimed_at desc, h.claim_id)
        from public.pawsport_offer_history(p_pet_id => p_pet_id, p_limit => 100) h
        join public.offer_claims c on c.id = h.claim_id), '[]'::jsonb)),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'event_id', ev.id, 'title', ev.title, 'starts_at', ev.starts_at, 'ends_at', ev.ends_at,
               'is_online', ev.is_online, 'service_area', ev.service_area, 'host', ho.public_name,
               'event_status', ev.status, 'attendance', a.status, 'responded_at', a.updated_at)
             order by ev.starts_at desc)
      from public.event_attendees a
      join public.events ev on ev.id = a.event_id
      left join public.organizations ho on ho.id = ev.organization_id
      where a.user_id = v_uid and ev.is_demo = v_pet.is_demo), '[]'::jsonb),
    'visit_log', jsonb_build_object(
      'visits', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'visit_id', e.id, 'visit_on', e.encounter_on, 'visit_kind', e.encounter_kind,
                 'practice_name', coalesce(e.practice_name, vo.public_name), 'reason', e.reason, 'summary', e.summary,
                 'source_kind', e.source_kind, 'verification_status', e.verification_status,
                 'vaccinations', coalesce((
                    select jsonb_agg(jsonb_build_object('name', v.vaccine_name, 'given_on', v.administered_on,
                                                        'next_due_on', v.expires_on) order by v.vaccine_name)
                    from public.pet_vaccinations v where v.encounter_id = e.id and v.record_status = 'active'), '[]'::jsonb),
                 'care', coalesce((
                    select jsonb_agg(jsonb_build_object('kind', c.care_kind, 'description', c.description,
                                                        'next_due_on', c.next_due_on) order by c.care_kind)
                    from public.pet_care_records c where c.encounter_id = e.id and c.record_status = 'active'), '[]'::jsonb))
               order by e.encounter_on desc, e.created_at desc)
        from public.pet_clinical_encounters e
        left join public.organizations vo on vo.id = e.veterinary_organization_id
        where e.pet_id = p_pet_id and e.record_status = 'active'), '[]'::jsonb),
      -- The latest active record per item; listed only when it has a due date.
      'due_next', coalesce((
        select jsonb_agg(jsonb_build_object('kind', x.kind, 'name', x.name, 'last_on', x.last_on, 'due_on', x.due_on,
                                            'due_soon', x.due_on <= current_date + 30, 'overdue', x.due_on < current_date)
                         order by x.due_on, x.name)
        from (
          select distinct on (y.kind, lower(y.name)) y.kind, y.name, y.last_on, y.due_on
          from (
            select 'vaccination'::text as kind, v.vaccine_name as name, v.administered_on as last_on, v.expires_on as due_on,
                   v.created_at
            from public.pet_vaccinations v where v.pet_id = p_pet_id and v.record_status = 'active'
            union all
            select c.care_kind, coalesce(c.description, c.care_kind), c.performed_on, c.next_due_on, c.created_at
            from public.pet_care_records c where c.pet_id = p_pet_id and c.record_status = 'active'
          ) y
          order by y.kind, lower(y.name), y.last_on desc, y.created_at desc
        ) x where x.due_on is not null), '[]'::jsonb))
  );
  return v_result;
end $$;
revoke all on function public.pawsport_view(uuid) from public, anon;
grant execute on function public.pawsport_view(uuid) to authenticated;

comment on table public.pawsport_certificates is
  'PawsPort P1 (#558): one certificate per verified adoption record. Server-issued; revoked only by an administrator or the issuing shelter (revoke_pawsport_certificate). Public verification: verify_pawsport_certificate.';
comment on table public.pet_profile_details is
  'PawsPort P1 (#558): Guardian-entered traits and care plus city, state and ZIP. Private; written by save_pet_profile_details.';
comment on table public.guardian_private_details is
  'PawsPort P1 (#558): the Guardian''s street address and emergency contact. Human data, readable by that Guardian only; never part of pet data.';

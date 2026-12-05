-- N1 M2 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- Pet and Guardian integrity prerequisites (D3/E1 LC-B2-0, verified portions):
-- the pet facts that later certification and eligibility work will rely on are
-- made server-owned for DIRECT CLIENT WRITES. Every legitimate path is kept:
--   * Guardian onboarding (save_guardian_onboarding_pet), adoption requests
--     (request_adoption_verification), shelter confirmation by token
--     (respond_to_adoption_verification), token issue and delivery, and the
--     pet media RPCs all run as SECURITY DEFINER and are not constrained;
--   * the Passport basics edit (name, species, breed, birth date, altered
--     status, weight) and the Passport microchip insert keep working unchanged;
--   * platform administrators (the administrator-reviewed evidence path) and
--     the service role are not constrained.
-- Pattern: the L3 organization guard. Only `authenticated` callers that are not
-- platform administrators are constrained; anon has no write policy here.
--
-- Deliberately NOT in this packet (need application coordination, product
-- decisions or a read-only hosted data check first):
--   * any policy switch or direct-DML revocation, including guardian_add;
--   * one-active-primary-guardian uniqueness, status/ended_at constraints and
--     any rule that depends on co-Guardian or transfer semantics (OD-B2-02);
--   * pet_media path pinning, visibility and public-photo changes;
--   * a species vocabulary (A1 labels), validated constraints over existing
--     rows, identifier normalization or the collision RPC;
--   * clinical tables, life status, lifecycle eligibility or certification. The
--     one-year compassionate transition after a pet's death is untouched: no
--     life-status, death or eligibility rule is added here.

-------------------------------------------------------------------------------
-- 1. Shared active-Guardian predicate (not yet used by existing policies)
-------------------------------------------------------------------------------
-- One definition for later policies and RPCs: an active guardianship row whose
-- status and end date agree. Existing policies keep their own predicates until
-- a separately approved policy switch.
create function private.is_active_guardian(
  p_pet_id uuid,
  p_user_id uuid,
  p_relationships text[] default array['primary']
) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_pet_id is not null and p_user_id is not null and exists (
    select 1 from public.guardianships g
    where g.pet_id = p_pet_id
      and g.guardian_id = p_user_id
      and g.relationship = any(coalesce(p_relationships, array['primary']))
      and g.status = 'active'
      and g.ended_at is null
  )
$$;
revoke all on function private.is_active_guardian(uuid, uuid, text[]) from public, anon, authenticated;

-- Each guard below constrains only direct writes by a signed-in client that is
-- not a platform administrator: current_user is 'authenticated' (the trigger
-- runs with the caller's rights; definer RPCs run as their owner and the
-- service role is trusted). The check is written inline in each guard because a
-- helper would have to be executable by every client.

-------------------------------------------------------------------------------
-- 2. Pets: server-owned system fields and compatible record validation (P01, P02)
-------------------------------------------------------------------------------
create function private.n1_guard_pet_system_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Compatible validation: a name or species that is being set must not be
  -- blank. Rows that are not changing those fields are not re-validated, so a
  -- legacy blank value never blocks an unrelated edit.
  if (tg_op = 'INSERT' or new.name is distinct from old.name)
     and (new.name is null or btrim(new.name) = '') then
    raise exception 'Pet name is required' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.species is distinct from old.species)
     and (new.species is null or btrim(new.species) = '') then
    raise exception 'Pet species is required' using errcode = '23514';
  end if;

  if current_user is distinct from 'authenticated' or private.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.shelter_confirmed_at is not null
       or coalesce(new.adopted_self_reported, false)
       or new.is_demo
       or new.onboarding_submission_id is not null
       or new.photo_path is not null
       or new.primary_photo_path is not null then
      raise exception 'Adoption, demo, onboarding and photo fields are set by the server' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.shelter_confirmed_at is distinct from old.shelter_confirmed_at
     or new.adopted_self_reported is distinct from old.adopted_self_reported
     or new.is_demo is distinct from old.is_demo
     or new.onboarding_submission_id is distinct from old.onboarding_submission_id
     or new.photo_path is distinct from old.photo_path
     or new.primary_photo_path is distinct from old.primary_photo_path then
    raise exception 'Provenance, adoption confirmation, demo, onboarding and photo fields are set by the server'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.n1_guard_pet_system_fields() from public, anon, authenticated;

create trigger pets_n1_system_fields before insert or update on public.pets
  for each row execute function private.n1_guard_pet_system_fields();

-------------------------------------------------------------------------------
-- 3. Pet identifiers: verification is set by the server (P06)
-------------------------------------------------------------------------------
-- A client records an identifier only as an unverified, Guardian-entered fact,
-- which is exactly what the Passport microchip form sends today.
create function private.n1_guard_pet_identifier_verification() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user is distinct from 'authenticated' or private.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.verification_status is distinct from 'unverified'
       or new.verified_at is not null
       or new.verified_by is not null
       or new.provenance_code is distinct from 'guardian_entered' then
      raise exception 'Identifier verification and provenance are set by the server' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.verification_status is distinct from old.verification_status
     or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by
     or new.provenance_code is distinct from old.provenance_code
     or new.pet_id is distinct from old.pet_id
     or new.created_by is distinct from old.created_by then
    raise exception 'Identifier verification and provenance are set by the server' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.n1_guard_pet_identifier_verification() from public, anon, authenticated;

create trigger pet_identifiers_n1_verification before insert or update on public.pet_identifiers
  for each row execute function private.n1_guard_pet_identifier_verification();

-------------------------------------------------------------------------------
-- 4. Adoption verification requests: no self-confirmation (D02, verified part)
-------------------------------------------------------------------------------
-- Status, token, delivery, reminder and responder fields are written only by the
-- request, token, delivery and shelter-response RPCs (or the platform / service
-- role, which keeps the administrator-reviewed evidence path open). A Guardian
-- may still create a draft and edit its own shelter details and evidence while
-- the existing policy allows it.
create function private.n1_guard_adoption_request_state() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user is distinct from 'authenticated' or private.is_platform_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status is distinct from 'draft'
       or new.token_digest is not null or new.token_expires_at is not null
       or new.sent_at is not null or new.viewed_at is not null or new.responded_at is not null
       or new.response_adoption_date is not null
       or new.responder_name is not null or new.responder_role is not null or new.responder_notes is not null
       or coalesce(new.reminder_count, 0) <> 0 or new.next_reminder_at is not null then
      raise exception 'A Guardian starts an adoption verification request as a draft; confirmation comes from the shelter or the platform'
        using errcode = '42501';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id
     or new.pet_id is distinct from old.pet_id
     or new.requested_by is distinct from old.requested_by
     or new.status is distinct from old.status
     or new.token_digest is distinct from old.token_digest
     or new.token_expires_at is distinct from old.token_expires_at
     or new.sent_at is distinct from old.sent_at
     or new.viewed_at is distinct from old.viewed_at
     or new.responded_at is distinct from old.responded_at
     or new.response_adoption_date is distinct from old.response_adoption_date
     or new.responder_name is distinct from old.responder_name
     or new.responder_role is distinct from old.responder_role
     or new.responder_notes is distinct from old.responder_notes
     or new.reminder_count is distinct from old.reminder_count
     or new.next_reminder_at is distinct from old.next_reminder_at
     or new.created_at is distinct from old.created_at then
    raise exception 'Verification status and shelter responses are set by the shelter or the platform'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.n1_guard_adoption_request_state() from public, anon, authenticated;

create trigger adoption_verification_requests_n1_state before insert or update on public.adoption_verification_requests
  for each row execute function private.n1_guard_adoption_request_state();

-- #607: card lookup limits and adoption review rules.
--   * A valid card or pet reference is answered whatever other visitors typed;
--     the hourly total for wrong codes applies to wrong codes only.
--   * The caller key prefers the address set by the network edge.
--   * An adoption accepted by a member of the shelter that recorded it goes to
--     the platform review list.
-- Forward-only. Undo: a new migration restoring the 20261211180000 and
-- 20261231210000 bodies. No existing row changes.

-------------------------------------------------------------------------------
-- 1. Card lookup limits
-------------------------------------------------------------------------------
create or replace function private.p1c_verify_caller_key() returns text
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
  v_ip := coalesce(nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
                   nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), ''));
  return encode(extensions.digest('ip:' || coalesce(v_ip, 'unknown'), 'sha256'), 'hex');
end $$;

-- The per-caller half of p1c_assert_verify_allowed, checked before any lookup.
create function private.p1c_assert_caller_allowed(p_key text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p1c_verify:' || p_key, 0));
  if (select count(*) from private.audit_events a
      where a.action = 'pawsport.verify_rejected' and a.created_at > now() - interval '15 minutes'
        and a.context ->> 'caller' = p_key) >= 10 then
    raise exception 'Too many incorrect codes. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_attempts';
  end if;
end $$;
revoke all on function private.p1c_assert_caller_allowed(text) from public, anon, authenticated;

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
  perform private.p1c_assert_caller_allowed(v_key);
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    v_code := 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4);
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = v_code and not c.is_demo;
  end if;
  if v_cert.id is null then
    perform private.p1c_assert_verify_allowed(v_key);
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return query select false, null::text, null::date, null::boolean;
    return;
  end if;
  v_valid := private.s1_certificate_stands(v_cert);
  return query select v_valid, v_cert.shelter_name, (v_cert.issued_at at time zone 'UTC')::date, not v_valid;
end $$;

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
  perform private.p1c_assert_caller_allowed(v_key);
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
    perform private.p1c_assert_verify_allowed(v_key);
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
-- 2. Adoptions that wait for platform review
-------------------------------------------------------------------------------
alter table private.adoption_activations drop constraint adoption_activations_conflict_reason_check;
alter table private.adoption_activations add constraint adoption_activations_conflict_reason_check
  check (conflict_reason is null or conflict_reason in
    ('existing_external_id', 'other_guardian', 'recorder_is_invitee', 'shelter_member'));

-- Why this person's acceptance needs platform review first, or null. Any
-- membership counts, whatever its status.
create function private.adoption_accept_review_reason(p_act private.adoption_activations, p_user uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when p_act.created_by = p_user then 'recorder_is_invitee'
    when exists (select 1 from public.organization_memberships m
                 where m.organization_id = p_act.shelter_organization_id and m.user_id = p_user) then 'shelter_member'
  end
$$;
revoke all on function private.adoption_accept_review_reason(private.adoption_activations, uuid) from public, anon, authenticated;

-- As S1, with the review rule above.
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

  v_conflict := private.adoption_accept_review_reason(v_act, v_user);
  if v_conflict is not null then
    null;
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

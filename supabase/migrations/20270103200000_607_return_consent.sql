-- #607: a return the shelter starts needs the Guardian's agreement, or an
-- administrator's approval with a note (owner decision, 2026-12-31).
--
--   * The Guardian agrees, or cancels. Agreeing changes nothing else: the
--     shelter still confirms that it has the pet.
--   * No answer after seven days: an administrator approves or refuses, with a
--     note. The seven days are a working default, in private.l4_answer_time().
--   * A return the Guardian starts is unchanged.

alter table private.pet_moves
  add column guardian_agreed_at timestamptz,
  add column approved_at timestamptz,
  add column approved_by uuid references public.profiles(id) on delete set null,
  add column approval_note text check (approval_note is null or char_length(approval_note) <= 1000),
  add constraint pet_moves_consent_kind check (
    (guardian_agreed_at is null and approved_at is null) or (move_kind = 'return' and started_side = 'shelter')),
  add constraint pet_moves_approval_note check ((approved_at is null) = (approval_note is null));
create index pet_moves_approved_by on private.pet_moves(approved_by);

create function private.l4_answer_time() returns interval
language sql immutable set search_path = '' as $$ select interval '7 days' $$;

-- Null when the Guardian started the move. Otherwise waiting, agreed or approved.
create function private.l4_consent_state(p_move private.pet_moves) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_move.move_kind <> 'return' or p_move.started_side <> 'shelter' then null
    when p_move.guardian_agreed_at is not null then 'agreed'
    when p_move.approved_at is not null then 'approved'
    else 'waiting' end
$$;

-- As before, and the recorded answer cannot change once the move is decided.
create or replace function private.l4_freeze_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'pet_move_events' then
    -- Only a deleted account may clear its own name.
    if new.actor_id is null and to_jsonb(new) - 'actor_id' = to_jsonb(old) - 'actor_id' then
      return new;
    end if;
  elsif tg_table_name = 'pet_moves' then
    if old.move_status in ('requested', 'in_review')
       or (new.move_status = old.move_status and new.pet_id = old.pet_id and new.move_kind = old.move_kind
           and new.decided_at = old.decided_at and new.decision_note is not distinct from old.decision_note
           and new.reason is not distinct from old.reason
           and new.guardian_agreed_at is not distinct from old.guardian_agreed_at
           and new.approved_at is not distinct from old.approved_at
           and new.approval_note is not distinct from old.approval_note) then
      return new;
    end if;
  elsif new.custody_status = old.custody_status and new.pet_id = old.pet_id
        and new.shelter_organization_id = old.shelter_organization_id
        and new.custody_started_at = old.custody_started_at then
    return new;
  end if;
  raise exception 'Record is append-only' using errcode = '23514', hint = 'history';
end $$;

create function public.agree_pet_return(p_move_id uuid)
returns table(move_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_move private.pet_moves;
begin
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  perform 1 from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  if v_user is null or v_move.id is null
     or not private.is_active_guardian(v_move.pet_id, v_user, array['primary'])
     or not exists (select 1 from public.guardianships g
                    where g.id = v_move.from_guardianship_id and g.guardian_id = v_user and g.ended_at is null) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  if v_move.move_status <> 'requested' or private.l4_consent_state(v_move) is null then
    raise exception 'This move is not waiting for your answer' using errcode = '23514', hint = 'not_open';
  end if;
  if v_move.guardian_agreed_at is not null then
    return query select v_move.id, false;
    return;
  end if;
  update private.pet_moves m set guardian_agreed_at = clock_timestamp() where m.id = v_move.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_user, 'pet_move.guardian_agreed', 'pet', v_move.pet_id, 'success', jsonb_build_object('move_id', v_move.id));
  return query select v_move.id, true;
end $$;

create function public.platform_decide_pet_return(p_move_id uuid, p_decision text, p_note text)
returns table(move_id uuid, move_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_move private.pet_moves;
  v_note text;
begin
  if v_user is null or not coalesce(private.is_platform_admin(), false) then
    raise exception 'Platform administrator access is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'refuse') then
    raise exception 'The decision must be approve or refuse' using errcode = '22023', hint = 'decision';
  end if;
  v_note := private.l4_reason(p_note);
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  perform 1 from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  if v_move.id is null or v_move.move_status <> 'requested'
     or private.l4_consent_state(v_move) is distinct from 'waiting' then
    raise exception 'This return is not waiting for a decision' using errcode = '23514', hint = 'not_open';
  end if;
  if clock_timestamp() < v_move.requested_at + private.l4_answer_time() then
    raise exception 'The Guardian still has time to answer' using errcode = '23514', hint = 'answer_time';
  end if;
  if p_decision = 'approve' then
    update private.pet_moves m
    set approved_at = clock_timestamp(), approved_by = v_user, approval_note = v_note where m.id = v_move.id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_user, 'pet_move.return_approved', 'pet', v_move.pet_id, 'success', jsonb_build_object('move_id', v_move.id));
    return query select v_move.id, 'requested'::text;
  else
    update private.pet_moves m
    set move_status = 'declined', decided_at = clock_timestamp(), decided_by = v_user, decision_note = v_note
    where m.id = v_move.id;
    return query select v_move.id, 'declined'::text;
  end if;
end $$;

-- As 20270102400000, and a return the shelter started needs its answer first.
create or replace function public.confirm_pet_move(p_move_id uuid, p_guardian jsonb default null)
returns table(move_id uuid, move_status text, shelter_pet_id uuid, activation_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_move private.pet_moves;
  v_pet public.pets;
  v_last private.shelter_pets;
  v_org public.organizations;
  v_g public.guardianships;
  v_chip text;
  v_new uuid;
  v_activation uuid;
  v_end text;
begin
  select m.* into v_move from private.pet_moves m where m.id = p_move_id;
  perform private.s5_assert_staff(v_move.shelter_organization_id);
  if v_move.move_kind = 'private_rehome' then
    raise exception 'An administrator reviews this move' using errcode = '42501';
  end if;
  -- Lock order: pet, move, guardianships, codes, card, custody.
  select p.* into v_pet from public.pets p where p.id = v_move.pet_id for no key update;
  select m.* into v_move from private.pet_moves m where m.id = p_move_id for update;
  perform private.s5_assert_staff(v_move.shelter_organization_id);
  if v_move.move_status <> 'requested' then
    raise exception 'This move is no longer open' using errcode = '23514', hint = 'not_open';
  end if;
  if private.l4_consent_state(v_move) = 'waiting' then
    raise exception 'The Guardian has not agreed to this return' using errcode = '23514', hint = 'consent_needed';
  end if;
  if v_pet.life_status <> 'living' or v_pet.record_status = 'withdrawn' then
    raise exception 'This pet record is not active' using errcode = '23514', hint = 'pet_not_active';
  end if;
  if v_move.move_kind = 'return' and p_guardian is not null then
    raise exception 'A return does not name a new Guardian' using errcode = '22023', hint = 'new_guardian';
  elsif v_move.move_kind = 'rehome' then
    perform private.p1_only_keys(p_guardian, array['adoption_date', 'consent_basis']);
  end if;
  if not exists (select 1 from public.guardianships g
                 where g.id = v_move.from_guardianship_id and g.ended_at is null) then
    raise exception 'The pet has a different Guardian now' using errcode = '23514', hint = 'not_open';
  end if;
  v_end := case when v_move.move_kind = 'return' then 'returned' else 'rehomed' end;

  -- Every Guardian's access ends; the trigger ends their open codes.
  for v_g in select g.* from public.guardianships g where g.pet_id = v_pet.id and g.ended_at is null order by g.id for update loop
    update public.guardianships g
    set status = 'ended', ended_at = clock_timestamp(), end_reason = v_end, ended_by = v_user where g.id = v_g.id;
    perform private.db1b_supersede_invitations(v_g.id, 'pet_' || v_end);
    perform private.db1b_log_pet_event(v_pet.id, 'guardianship_ended', v_user, 'shelter', v_g.id, v_move.id,
                                       v_g.relationship, 'ended', v_end);
  end loop;
  perform private.l4_close_guardian_codes(v_pet.id, null);
  perform private.l4_close_open_proof(v_pet.id, v_user, 'pet_' || v_end);
  update private.pet_moves m
  set move_status = 'ended', decided_at = clock_timestamp(), decided_by = v_user, decision_note = 'pet_' || v_end
  where m.pet_id = v_pet.id and m.move_status = 'in_review';
  update public.pet_adoption_records r set record_status = 'ended'
  where r.pet_id = v_pet.id and r.record_status in ('verified', 'under_review');
  perform private.l4_clear_home_details(v_pet.id);
  update public.pets p
  set guardianship_revision = p.guardianship_revision + 1, record_status = 'active',
      record_status_changed_at = case when p.record_status <> 'active' then clock_timestamp() else p.record_status_changed_at end,
      status_revision = p.status_revision + (p.record_status <> 'active')::integer
  where p.id = v_pet.id;

  -- A new custody period for the same pet, with the shelter's own facts.
  select s.* into v_last from private.shelter_pets s
  where s.pet_id = v_pet.id and s.shelter_organization_id = v_move.shelter_organization_id
  order by s.custody_started_at desc, s.id limit 1;
  select private.cl07_normalize_chip(i.identifier_value) into v_chip from public.pet_identifiers i
  where i.pet_id = v_pet.id and i.identifier_type = 'microchip'
    and private.cl07_normalize_chip(i.identifier_value) ~ '^[0-9A-Z]{9,15}$'
  order by i.created_at limit 1;
  select o.* into v_org from public.organizations o where o.id = v_move.shelter_organization_id;
  insert into private.shelter_pets(shelter_organization_id, pet_id, created_by, pet_name, species, breed, sex,
    approximate_birth_date, microchip_number, source_animal_id, report_card, is_demo)
  values (v_move.shelter_organization_id, v_pet.id, v_user, left(coalesce(nullif(btrim(v_pet.name), ''), 'Unnamed pet'), 100),
    left(coalesce(nullif(btrim(v_pet.species), ''), v_last.species, 'Unknown'), 50), left(v_pet.breed, 100),
    case when v_pet.sex in ('female', 'male', 'unknown') then v_pet.sex end, v_pet.approximate_birth_date,
    coalesce(v_chip, v_last.microchip_number), v_last.source_animal_id, coalesce(v_last.report_card, '{}'::jsonb), v_pet.is_demo)
  returning id into v_new;

  -- The same card now stands on the shelter's custody, until the next
  -- verified adoption takes it over. A revoked card stays revoked.
  update public.pawsport_certificates c
  set adoption_record_id = null, shelter_pet_id = v_new, shelter_organization_id = v_org.id,
      shelter_name = left(coalesce(nullif(btrim(v_org.public_name), ''), c.shelter_name), 200)
  where c.id = (select k.id from public.pawsport_certificates k where k.pet_id = v_pet.id
                order by (k.status = 'active') desc, (k.adoption_record_id = v_move.adoption_record_id) desc nulls last,
                         k.issued_at desc, k.id limit 1);

  update private.pet_moves m
  set move_status = 'confirmed', decided_at = clock_timestamp(), decided_by = v_user, shelter_pet_id = v_new,
      new_guardian_name = null, new_guardian_email = null
  where m.id = v_move.id;
  perform private.s1_audit(v_user, 'returned', v_new, jsonb_build_object('pet_id', v_pet.id, 'move_id', v_move.id, 'move_kind', v_move.move_kind));

  if v_move.move_kind = 'rehome' then
    -- Not an adoption yet: paperwork, invitation and acceptance follow.
    select n.activation_id into v_activation from public.name_shelter_pet_guardian(v_new,
      p_guardian || jsonb_build_object('adopter_name', v_move.new_guardian_name, 'adopter_email', v_move.new_guardian_email)) n;
  end if;
  return query select v_move.id, 'confirmed'::text, v_new, v_activation;
end $$;

drop function public.list_pet_moves(uuid);
create function public.list_pet_moves(p_shelter_organization_id uuid default null)
returns table(move_id uuid, pet_id uuid, pet_name text, move_kind text, move_status text, started_side text,
              shelter_organization_id uuid, shelter_name text, reason text, new_guardian_name text, new_guardian_email text,
              requested_at timestamptz, decided_at timestamptz, shelter_pet_id uuid, can_confirm boolean,
              can_close boolean, can_review boolean, consent_state text, can_agree boolean,
              can_decide boolean, decision_opens_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := coalesce(private.is_platform_admin(), false);
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is not null and not v_admin then
    perform private.s5_assert_staff(p_shelter_organization_id);
  end if;
  return query
  select m.id, m.pet_id, p.name, m.move_kind, m.move_status, m.started_side, m.shelter_organization_id, o.public_name,
    case when v_staff.yes or v_from.yes or v_admin then m.reason end,
    case when v_staff.yes or v_from.yes or v_admin then m.new_guardian_name end,
    case when v_staff.yes or v_from.yes or v_admin then m.new_guardian_email end,
    m.requested_at, m.decided_at, case when v_staff.yes or v_admin then m.shelter_pet_id end,
    v_staff.yes and m.move_status = 'requested' and private.l4_consent_state(m) is distinct from 'waiting',
    (v_staff.yes or v_from.yes) and m.move_status = 'requested',
    v_admin and m.move_status = 'in_review',
    private.l4_consent_state(m),
    m.move_status = 'requested' and private.l4_consent_state(m) = 'waiting'
      and private.is_active_guardian(m.pet_id, v_user, array['primary']) and v_from.yes,
    v_admin and m.move_status = 'requested' and private.l4_consent_state(m) = 'waiting'
      and clock_timestamp() >= m.requested_at + private.l4_answer_time(),
    case when m.move_status = 'requested' and private.l4_consent_state(m) = 'waiting'
      then m.requested_at + private.l4_answer_time() end
  from private.pet_moves m
  join public.pets p on p.id = m.pet_id
  left join public.organizations o on o.id = m.shelter_organization_id
  cross join lateral (select p_shelter_organization_id is not null
                        and coalesce(private.cl07_is_shelter_member(m.shelter_organization_id, v_user), false) as yes) v_staff
  cross join lateral (select exists (select 1 from public.guardianships g
                        where g.id = m.from_guardianship_id and g.guardian_id = v_user) as yes) v_from
  where case
    when p_shelter_organization_id is not null then m.shelter_organization_id = p_shelter_organization_id
    else v_admin or v_from.yes or exists (select 1 from public.guardianships g
                                          where g.id = m.to_guardianship_id and g.guardian_id = v_user) end
  order by (m.decided_at is null) desc, m.requested_at desc
  limit 200;
end $$;

revoke all on function private.l4_answer_time(), private.l4_consent_state(private.pet_moves) from public, anon, authenticated;
revoke all on function public.agree_pet_return(uuid), public.platform_decide_pet_return(uuid, text, text),
  public.list_pet_moves(uuid) from public, anon;
grant execute on function public.agree_pet_return(uuid), public.platform_decide_pet_return(uuid, text, text),
  public.list_pet_moves(uuid) to authenticated;

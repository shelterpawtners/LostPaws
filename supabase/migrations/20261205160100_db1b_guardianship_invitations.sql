-- DB-1 slice B (#253), part 2 of 4: co-Guardian and transfer invitations,
-- ending a guardianship, and the pet record status.
--
-- Locking rule for every RPC in slice B: authorize with plain reads, then lock
-- the pet row (FOR UPDATE), then lock the specific row, then authorize again.
-- Every guardianship change also increments pets.guardianship_revision, so a
-- REPEATABLE READ caller holding a stale view fails with 40001 instead of
-- acting on authority it has lost.

-------------------------------------------------------------------------------
-- 1. Invitation tokens
-------------------------------------------------------------------------------
alter table private.secure_tokens drop constraint secure_tokens_purpose_check;
alter table private.secure_tokens add constraint secure_tokens_purpose_check
  check (purpose in ('pet_passport', 'guardian_redemption', 'partner_offer', 'shelter_transfer',
                     'adoption_verification', 'guardianship_invitation'));

-------------------------------------------------------------------------------
-- 2. Invitations
-------------------------------------------------------------------------------
create table public.guardianship_invitations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  invitation_kind text not null check (invitation_kind in ('co_guardian', 'primary_transfer')),
  invited_by uuid references public.profiles(id) on delete set null,
  inviter_guardianship_id uuid not null references public.guardianships(id) on delete cascade,
  status text not null default 'open'
    check (status in ('open', 'accepted', 'declined', 'revoked', 'expired', 'superseded')),
  expires_at timestamptz not null,
  responded_by uuid references public.profiles(id) on delete set null,
  responded_at timestamptz,
  resulting_guardianship_id uuid references public.guardianships(id) on delete set null,
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((status = 'open') = (responded_at is null)),
  check (status <> 'accepted' or resulting_guardianship_id is not null)
);
create unique index guardianship_invitations_one_open_transfer
  on public.guardianship_invitations(pet_id) where invitation_kind = 'primary_transfer' and status = 'open';
create index guardianship_invitations_pet on public.guardianship_invitations(pet_id, created_at desc);
create index guardianship_invitations_inviter on public.guardianship_invitations(inviter_guardianship_id) where status = 'open';

alter table public.guardianships add constraint guardianships_invitation_fk
  foreign key (invitation_id) references public.guardianship_invitations(id) on delete set null;

create trigger guardianship_invitations_touch before update on public.guardianship_invitations
  for each row execute function private.touch();

comment on table public.guardianship_invitations is
  'Invitations from the active primary Guardian: co_guardian adds a co-Guardian; primary_transfer hands the pet to the person who accepts. The raw token is returned once, to the inviter, who shares it. Only the digest is stored (private.secure_tokens).';

alter table public.guardianship_invitations enable row level security;
revoke all on table public.guardianship_invitations from anon, authenticated;
grant select on table public.guardianship_invitations to authenticated, service_role;
-- The active primary sees the pet's invitations; whoever responded sees theirs.
create policy guardianship_invitations_read on public.guardianship_invitations for select to authenticated
  using (private.is_active_guardian(pet_id, (select auth.uid()), array['primary'])
         or responded_by = (select auth.uid())
         or private.is_platform_admin());

-------------------------------------------------------------------------------
-- 3. Internal helpers
-------------------------------------------------------------------------------
create function private.db1b_token_digest(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(trim(p_token), 'sha256'), 'hex')
$$;
revoke all on function private.db1b_token_digest(text) from public, anon, authenticated;

-- Closes open invitations that were issued under a guardianship that has just
-- ended, and revokes their tokens.
create function private.db1b_supersede_invitations(p_guardianship_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.secure_tokens t set revoked_at = coalesce(t.revoked_at, clock_timestamp())
  from public.guardianship_invitations i
  where i.inviter_guardianship_id = p_guardianship_id and i.status = 'open'
    and t.purpose = 'guardianship_invitation' and t.target_type = 'guardianship_invitation'
    and t.target_id = i.id and t.used_at is null;
  update public.guardianship_invitations
  set status = 'superseded', responded_at = clock_timestamp(), status_reason = p_reason
  where inviter_guardianship_id = p_guardianship_id and status = 'open';
end $$;
revoke all on function private.db1b_supersede_invitations(uuid, text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Create an invitation (active primary Guardian)
-------------------------------------------------------------------------------
create function public.create_guardianship_invitation(
  p_pet_id uuid,
  p_invitation_kind text
) returns table(invitation_id uuid, invitation_token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
  v_guardianship uuid;
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_expires timestamptz := clock_timestamp() + interval '14 days';
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_invitation_kind is null or p_invitation_kind not in ('co_guardian', 'primary_transfer') then
    raise exception 'Invitation kind must be co_guardian or primary_transfer' using errcode = '22023';
  end if;
  if not private.is_active_guardian(p_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;

  select * into v_pet from public.pets where id = p_pet_id for update;
  select g.id into v_guardianship from public.guardianships g
  where g.pet_id = p_pet_id and g.guardian_id = v_user and g.relationship = 'primary'
    and g.status = 'active' and g.ended_at is null;
  if v_guardianship is null then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  if v_pet.record_status <> 'active' then
    raise exception 'This pet record is not active' using errcode = '23514';
  end if;
  if p_invitation_kind = 'primary_transfer' and v_pet.life_status = 'deceased' then
    raise exception 'A transfer is not available for a pet reported as deceased' using errcode = '23514';
  end if;
  if p_invitation_kind = 'co_guardian' and (
      select count(*) from public.guardianship_invitations i
      where i.pet_id = p_pet_id and i.invitation_kind = 'co_guardian' and i.status = 'open'
        and i.expires_at > clock_timestamp()) >= 5 then
    raise exception 'Up to five co-Guardian invitations may be open at once' using errcode = '23514';
  end if;

  -- A new transfer invitation replaces an open one.
  if p_invitation_kind = 'primary_transfer' then
    update private.secure_tokens t set revoked_at = coalesce(t.revoked_at, clock_timestamp())
    from public.guardianship_invitations i
    where i.pet_id = p_pet_id and i.invitation_kind = 'primary_transfer' and i.status = 'open'
      and t.purpose = 'guardianship_invitation' and t.target_id = i.id and t.used_at is null;
    update public.guardianship_invitations i
    set status = 'superseded', responded_at = clock_timestamp(), status_reason = 'replaced_by_new_transfer_invitation'
    where i.pet_id = p_pet_id and i.invitation_kind = 'primary_transfer' and i.status = 'open';
  end if;

  insert into public.guardianship_invitations(pet_id, invitation_kind, invited_by, inviter_guardianship_id, expires_at, is_demo)
  values (p_pet_id, p_invitation_kind, v_user, v_guardianship, v_expires, v_pet.is_demo)
  returning id into v_id;

  insert into private.secure_tokens(purpose, token_digest, target_type, target_id, expires_at, created_by)
  values ('guardianship_invitation', private.db1b_token_digest(v_token), 'guardianship_invitation', v_id, v_expires, v_user);

  perform private.db1b_log_pet_event(p_pet_id, 'invitation_created', v_user, 'guardian', v_guardianship, v_id,
                                     null, p_invitation_kind, null);

  return query select v_id, v_token, v_expires;
end $$;

-------------------------------------------------------------------------------
-- 5. Preview an invitation by token (signed-in invitee)
-------------------------------------------------------------------------------
create function public.guardianship_invitation_by_token(p_token text)
returns table(invitation_kind text, pet_name text, pet_species text, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_token)), 0) < 32 then
    return;
  end if;
  return query
  select i.invitation_kind, p.name, p.species, i.expires_at
  from private.secure_tokens t
  join public.guardianship_invitations i on i.id = t.target_id
  join public.pets p on p.id = i.pet_id
  where t.token_digest = private.db1b_token_digest(p_token)
    and t.purpose = 'guardianship_invitation' and t.revoked_at is null and t.used_at is null
    and i.status = 'open' and i.expires_at > now();
end $$;

-------------------------------------------------------------------------------
-- 6. Accept an invitation
-------------------------------------------------------------------------------
-- result: accepted, already_guardian or unavailable (unknown, used, expired,
-- revoked or no longer valid because the inviter is no longer the primary).
create function public.accept_guardianship_invitation(p_token text)
returns table(result text, pet_id uuid, relationship text, guardianship_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_invitation_id uuid;
  v_pet_id uuid;
  v_inv public.guardianship_invitations;
  v_pet public.pets;
  v_inviter public.guardianships;
  v_existing public.guardianships;
  v_new uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_token)), 0) < 32 then
    return query select 'unavailable'::text, null::uuid, null::text, null::uuid;
    return;
  end if;

  -- Possession of a live token is the authorization. Resolve it without locks.
  select t.target_id into v_invitation_id from private.secure_tokens t
  where t.token_digest = private.db1b_token_digest(p_token)
    and t.purpose = 'guardianship_invitation' and t.revoked_at is null and t.used_at is null;
  if v_invitation_id is null then
    return query select 'unavailable'::text, null::uuid, null::text, null::uuid;
    return;
  end if;
  select i.pet_id into v_pet_id from public.guardianship_invitations i where i.id = v_invitation_id;

  -- Lock order: pet, invitation, token.
  select * into v_pet from public.pets p where p.id = v_pet_id for update;
  select * into v_inv from public.guardianship_invitations i where i.id = v_invitation_id for update;
  perform 1 from private.secure_tokens t
  where t.purpose = 'guardianship_invitation' and t.target_id = v_invitation_id and t.used_at is null and t.revoked_at is null
  for update;
  if not found or v_inv.status <> 'open' then
    return query select 'unavailable'::text, null::uuid, null::text, null::uuid;
    return;
  end if;

  if v_inv.expires_at <= clock_timestamp() then
    update public.guardianship_invitations set status = 'expired', responded_at = clock_timestamp()
    where id = v_inv.id;
    update private.secure_tokens set revoked_at = clock_timestamp()
    where purpose = 'guardianship_invitation' and target_id = v_inv.id and used_at is null and revoked_at is null;
    return query select 'unavailable'::text, null::uuid, null::text, null::uuid;
    return;
  end if;

  select * into v_inviter from public.guardianships g where g.id = v_inv.inviter_guardianship_id;
  if v_inviter.id is null or v_inviter.relationship <> 'primary' or v_inviter.status <> 'active'
     or v_inviter.ended_at is not null or v_pet.record_status <> 'active' then
    update public.guardianship_invitations
    set status = 'superseded', responded_at = clock_timestamp(), status_reason = 'inviter_no_longer_primary_or_record_inactive'
    where id = v_inv.id;
    update private.secure_tokens set revoked_at = clock_timestamp()
    where purpose = 'guardianship_invitation' and target_id = v_inv.id and used_at is null and revoked_at is null;
    return query select 'unavailable'::text, null::uuid, null::text, null::uuid;
    return;
  end if;

  if v_inviter.guardian_id = v_user then
    raise exception 'You cannot accept your own invitation' using errcode = '23514';
  end if;

  select * into v_existing from public.guardianships g
  where g.pet_id = v_pet_id and g.guardian_id = v_user and g.ended_at is null
  for update;

  if v_inv.invitation_kind = 'co_guardian' then
    if v_existing.id is not null then
      return query select 'already_guardian'::text, v_pet_id, v_existing.relationship, v_existing.id;
      return;
    end if;
    insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, started_by, invitation_id)
    values (v_pet_id, v_user, 'co_guardian', 'active', clock_timestamp(), 'invitation', v_user, v_inv.id)
    returning id into v_new;
  else
    if v_pet.life_status = 'deceased' then
      raise exception 'A transfer is not available for a pet reported as deceased' using errcode = '23514';
    end if;
    -- The former primary's guardianship ends; their open invitations close.
    update public.guardianships
    set status = 'ended', ended_at = clock_timestamp(), end_reason = 'transferred', ended_by = v_user
    where id = v_inviter.id;
    perform private.db1b_supersede_invitations(v_inviter.id, 'primary_transferred');
    perform private.db1b_log_pet_event(v_pet_id, 'guardianship_ended', v_user, 'invitee', v_inviter.id, v_inv.id,
                                       'primary', 'ended', 'transferred');
    -- An existing co-Guardian who accepts is promoted: that row ends, a primary row starts.
    if v_existing.id is not null then
      update public.guardianships
      set status = 'ended', ended_at = clock_timestamp(), end_reason = 'promoted', ended_by = v_user
      where id = v_existing.id;
      perform private.db1b_log_pet_event(v_pet_id, 'guardianship_ended', v_user, 'invitee', v_existing.id, v_inv.id,
                                         v_existing.relationship, 'ended', 'promoted');
    end if;
    insert into public.guardianships(pet_id, guardian_id, relationship, status, started_at, start_reason, started_by, invitation_id)
    values (v_pet_id, v_user, 'primary', 'active', clock_timestamp(), 'transfer', v_user, v_inv.id)
    returning id into v_new;
  end if;

  update public.guardianship_invitations
  set status = 'accepted', responded_by = v_user, responded_at = clock_timestamp(), resulting_guardianship_id = v_new
  where id = v_inv.id;
  update private.secure_tokens set used_at = clock_timestamp()
  where purpose = 'guardianship_invitation' and target_id = v_inv.id and used_at is null and revoked_at is null;
  update public.pets set guardianship_revision = guardianship_revision + 1 where id = v_pet_id;

  perform private.db1b_log_pet_event(v_pet_id, 'invitation_accepted', v_user, 'invitee', v_new, v_inv.id,
                                     'open', 'accepted', null);
  perform private.db1b_log_pet_event(v_pet_id, 'guardianship_started', v_user, 'invitee', v_new, v_inv.id,
                                     null, case when v_inv.invitation_kind = 'co_guardian' then 'co_guardian' else 'primary' end,
                                     case when v_inv.invitation_kind = 'co_guardian' then 'invitation' else 'transfer' end);

  return query select 'accepted'::text, v_pet_id,
    case when v_inv.invitation_kind = 'co_guardian' then 'co_guardian' else 'primary' end, v_new;
end $$;

-------------------------------------------------------------------------------
-- 7. Decline an invitation (invitee) and revoke one (primary or administrator)
-------------------------------------------------------------------------------
create function public.decline_guardianship_invitation(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_invitation_id uuid;
  v_inv public.guardianship_invitations;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_token)), 0) < 32 then
    return 'unavailable';
  end if;
  select t.target_id into v_invitation_id from private.secure_tokens t
  where t.token_digest = private.db1b_token_digest(p_token)
    and t.purpose = 'guardianship_invitation' and t.revoked_at is null and t.used_at is null;
  if v_invitation_id is null then
    return 'unavailable';
  end if;
  perform 1 from public.pets p
  where p.id = (select i.pet_id from public.guardianship_invitations i where i.id = v_invitation_id) for update;
  select * into v_inv from public.guardianship_invitations i where i.id = v_invitation_id for update;
  if v_inv.status <> 'open' or v_inv.expires_at <= clock_timestamp() then
    return 'unavailable';
  end if;
  if v_inv.invited_by = v_user then
    raise exception 'Revoke your own invitation instead of declining it' using errcode = '23514';
  end if;
  update public.guardianship_invitations
  set status = 'declined', responded_by = v_user, responded_at = clock_timestamp()
  where id = v_inv.id;
  update private.secure_tokens set used_at = clock_timestamp()
  where purpose = 'guardianship_invitation' and target_id = v_inv.id and used_at is null and revoked_at is null;
  perform private.db1b_log_pet_event(v_inv.pet_id, 'invitation_declined', v_user, 'invitee', null, v_inv.id,
                                     'open', 'declined', null);
  return 'declined';
end $$;

create function public.revoke_guardianship_invitation(p_invitation_id uuid, p_reason text default null)
returns table(invitation_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_admin boolean := private.is_platform_admin();
  v_inv public.guardianship_invitations;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select i.pet_id into v_pet_id from public.guardianship_invitations i where i.id = p_invitation_id;
  if v_pet_id is null or not (v_admin or private.is_active_guardian(v_pet_id, v_user, array['primary'])) then
    raise exception 'Not authorized for this invitation' using errcode = '42501';
  end if;
  perform 1 from public.pets where id = v_pet_id for update;
  if not (v_admin or private.is_active_guardian(v_pet_id, v_user, array['primary'])) then
    raise exception 'Not authorized for this invitation' using errcode = '42501';
  end if;
  select * into v_inv from public.guardianship_invitations where id = p_invitation_id for update;
  if v_inv.status <> 'open' then
    return query select v_inv.status, false;
    return;
  end if;
  update public.guardianship_invitations
  set status = 'revoked', responded_at = clock_timestamp(), status_reason = left(nullif(trim(p_reason), ''), 500)
  where id = v_inv.id;
  update private.secure_tokens set revoked_at = clock_timestamp()
  where purpose = 'guardianship_invitation' and target_id = v_inv.id and used_at is null and revoked_at is null;
  perform private.db1b_log_pet_event(v_pet_id, 'invitation_revoked', v_user,
                                     case when v_admin then 'platform_admin' else 'guardian' end,
                                     v_inv.inviter_guardianship_id, v_inv.id, 'open', 'revoked', nullif(trim(p_reason), ''));
  return query select 'revoked'::text, true;
end $$;

-------------------------------------------------------------------------------
-- 8. End a guardianship
-------------------------------------------------------------------------------
-- A co-Guardian may leave; the primary may remove a co-Guardian; an
-- administrator may end any guardianship (reason required). A primary hands
-- the pet over by transfer invitation instead of leaving.
create function public.end_guardianship(p_guardianship_id uuid, p_reason text default null)
returns table(guardianship_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_admin boolean := private.is_platform_admin();
  v_row public.guardianships;
  v_end_reason text;
  v_role text;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_row from public.guardianships where id = p_guardianship_id;
  if v_row.id is null then
    raise exception 'Not authorized for this guardianship' using errcode = '42501';
  end if;

  -- Coarse authorization with plain reads: an administrator, the person on
  -- the row, or the pet's active primary. Then lock and decide exactly.
  if not (v_admin or v_row.guardian_id = v_user
          or private.is_active_guardian(v_row.pet_id, v_user, array['primary'])) then
    raise exception 'Not authorized for this guardianship' using errcode = '42501';
  end if;
  perform 1 from public.pets where id = v_row.pet_id for update;
  select * into v_row from public.guardianships where id = p_guardianship_id for update;
  if v_row.ended_at is not null then
    return query select v_row.status, false;
    return;
  end if;
  if v_row.guardian_id = v_user and v_row.relationship = 'co_guardian' then
    v_end_reason := 'left'; v_role := 'guardian';
  elsif v_row.relationship = 'co_guardian' and private.is_active_guardian(v_row.pet_id, v_user, array['primary']) then
    v_end_reason := 'removed_by_primary'; v_role := 'guardian';
  elsif v_admin then
    v_end_reason := 'administrator'; v_role := 'platform_admin';
  elsif v_row.guardian_id = v_user and v_row.relationship = 'primary' then
    raise exception 'A primary Guardian hands the pet over with a transfer invitation' using errcode = '23514';
  else
    raise exception 'Not authorized for this guardianship' using errcode = '42501';
  end if;

  if v_end_reason = 'administrator' and coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required' using errcode = '22023';
  end if;

  update public.guardianships
  set status = 'ended', ended_at = clock_timestamp(), end_reason = v_end_reason, ended_by = v_user
  where id = v_row.id;
  perform private.db1b_supersede_invitations(v_row.id, 'inviter_guardianship_ended');
  update public.pets set guardianship_revision = guardianship_revision + 1 where id = v_row.pet_id;
  perform private.db1b_log_pet_event(v_row.pet_id, 'guardianship_ended', v_user, v_role, v_row.id, null,
                                     v_row.relationship, 'ended', coalesce(nullif(trim(p_reason), ''), v_end_reason));
  return query select 'ended'::text, true;
end $$;

-------------------------------------------------------------------------------
-- 9. Pet record status
-------------------------------------------------------------------------------
-- archive / restore: the active primary Guardian or an administrator.
-- withdraw (any state -> withdrawn) and restoring a withdrawn record: an
-- administrator only, with a reason.
create function public.set_pet_record_status(
  p_pet_id uuid,
  p_action text,
  p_expected_revision integer default null,
  p_reason text default null
) returns table(record_status text, status_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_admin boolean := private.is_platform_admin();
  v_pet public.pets;
  v_target text;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('archive', 'restore', 'withdraw') then
    raise exception 'Action must be archive, restore or withdraw' using errcode = '22023';
  end if;
  if p_pet_id is null or not (v_admin or private.is_active_guardian(p_pet_id, v_user, array['primary'])) then
    raise exception 'Not authorized for this pet' using errcode = '42501';
  end if;
  select * into v_pet from public.pets p where p.id = p_pet_id for update;
  if v_pet.id is null or not (v_admin or private.is_active_guardian(p_pet_id, v_user, array['primary'])) then
    raise exception 'Not authorized for this pet' using errcode = '42501';
  end if;
  if p_action = 'withdraw' or (p_action = 'restore' and v_pet.record_status = 'withdrawn') then
    if not v_admin then
      raise exception 'Only an administrator can withdraw or restore a withdrawn record' using errcode = '42501';
    end if;
    if coalesce(trim(p_reason), '') = '' then
      raise exception 'A reason is required' using errcode = '22023';
    end if;
  end if;
  if p_expected_revision is not null and p_expected_revision <> v_pet.status_revision then
    raise exception 'The pet changed since it was read' using errcode = '40001';
  end if;

  v_target := case p_action when 'archive' then 'archived' when 'restore' then 'active' else 'withdrawn' end;
  if v_target = v_pet.record_status then
    return query select v_pet.record_status, v_pet.status_revision, false;
    return;
  end if;
  if p_action = 'archive' and v_pet.record_status <> 'active' then
    raise exception 'Only an active record can be archived' using errcode = '23514';
  end if;

  update public.pets p
  set record_status = v_target, record_status_changed_at = clock_timestamp(), status_revision = p.status_revision + 1
  where p.id = p_pet_id;
  perform private.db1b_log_pet_event(p_pet_id, 'record_status_changed', v_user,
                                     case when v_admin and not private.is_active_guardian(p_pet_id, v_user, array['primary'])
                                          then 'platform_admin' else 'guardian' end,
                                     null, null, v_pet.record_status, v_target, nullif(trim(p_reason), ''));
  return query select v_target, v_pet.status_revision + 1, true;
end $$;

-------------------------------------------------------------------------------
-- 10. Grants
-------------------------------------------------------------------------------
revoke all on function public.create_guardianship_invitation(uuid, text) from public, anon;
revoke all on function public.guardianship_invitation_by_token(text) from public, anon;
revoke all on function public.accept_guardianship_invitation(text) from public, anon;
revoke all on function public.decline_guardianship_invitation(text) from public, anon;
revoke all on function public.revoke_guardianship_invitation(uuid, text) from public, anon;
revoke all on function public.end_guardianship(uuid, text) from public, anon;
revoke all on function public.set_pet_record_status(uuid, text, integer, text) from public, anon;
grant execute on function public.create_guardianship_invitation(uuid, text) to authenticated;
grant execute on function public.guardianship_invitation_by_token(text) to authenticated;
grant execute on function public.accept_guardianship_invitation(text) to authenticated;
grant execute on function public.decline_guardianship_invitation(text) to authenticated;
grant execute on function public.revoke_guardianship_invitation(uuid, text) to authenticated;
grant execute on function public.end_guardianship(uuid, text) to authenticated;
grant execute on function public.set_pet_record_status(uuid, text, integer, text) to authenticated;

-- #607: proof of adoption is the adoption paperwork plus confirmation from the
-- shelter or rescue itself. Every route to a verified adoption needs both.
--
-- * A Guardian asks: an administrator approves the Guardian's uploaded file,
--   and only once the shelter's confirmation is recorded. A confirmation is
--   the shelter's own reply (from an approved contact, or accepted by an
--   administrator), or one an administrator records with who, how and a note.
--   A reply alone no longer completes the adoption; it is kept as the
--   confirmation until the file is approved.
-- * A shelter records the adoption itself: its record is the confirmation, and
--   its staff upload the file before the Guardian is invited.
--
-- One check on pet_adoption_record_sources enforces this for every writer.
-- An administrator does not decide their own adoption.
-- Adoptions verified before this migration keep their status.
-- Files stay in the private bucket adoption-evidence. Nothing here deletes them.

-------------------------------------------------------------------------------
-- 1. The shelter's confirmation of a Guardian's adoption
-------------------------------------------------------------------------------
create table public.adoption_shelter_confirmations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pets(id) on delete cascade,
  -- The Guardian whose adoption was confirmed.
  guardian_id uuid references public.profiles(id) on delete set null,
  confirmation_source text not null check (confirmation_source in ('shelter_reply', 'recorded_by_admin')),
  adoption_verification_request_id uuid unique references public.adoption_verification_requests(id) on delete cascade,
  adoption_evidence_review_id uuid unique references public.adoption_evidence_reviews(id) on delete cascade,
  shelter_name text not null check (btrim(shelter_name) <> '' and char_length(shelter_name) <= 200),
  shelter_organization_id uuid references public.organizations(id) on delete set null,
  confirmed_by text check (confirmed_by is null or char_length(confirmed_by) <= 200),
  method text check (method is null or method in ('email', 'phone', 'in_person', 'website_or_social')),
  confirmed_at timestamptz not null,
  reported_adoption_date date,
  note text check (note is null or char_length(note) <= 1000),
  recorded_by uuid references public.profiles(id) on delete set null,
  is_demo boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(adoption_verification_request_id, adoption_evidence_review_id) = 1),
  check ((confirmation_source = 'shelter_reply') = (adoption_verification_request_id is not null)),
  check (confirmation_source = 'shelter_reply'
         or (confirmed_by is not null and method is not null and note is not null))
);
create index adoption_shelter_confirmations_pet on public.adoption_shelter_confirmations(pet_id);
create index adoption_shelter_confirmations_guardian on public.adoption_shelter_confirmations(guardian_id);
create index adoption_shelter_confirmations_organization on public.adoption_shelter_confirmations(shelter_organization_id);
create index adoption_shelter_confirmations_recorded_by on public.adoption_shelter_confirmations(recorded_by);
comment on table public.adoption_shelter_confirmations is
  '#607: a shelter or rescue confirmed a Guardian''s adoption. Needed, with the uploaded paperwork, before an administrator can verify it. Administrators only; written by RPCs.';

alter table public.adoption_shelter_confirmations enable row level security;
revoke all on table public.adoption_shelter_confirmations from public, anon, authenticated;
grant select on table public.adoption_shelter_confirmations to authenticated, service_role;
create policy adoption_shelter_confirmations_admin_read on public.adoption_shelter_confirmations for select to authenticated
  using ((select private.is_platform_admin()));

-- Accepting a shelter's reply no longer completes the adoption by itself.
do $$
declare
  v_name text;
begin
  select c.conname into strict v_name from pg_constraint c
  where c.conrelid = 'public.shelter_confirmation_reviews'::regclass and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%adoption_record_id IS NOT NULL%';
  execute format('alter table public.shelter_confirmation_reviews drop constraint %I', v_name);
end $$;

-- The confirmation that counts for a paperwork review: recorded on it, or the
-- shelter's reply to the same Guardian about the same pet. One from before a
-- revocation does not count again.
create function private.adoption_confirmation_for(p_review_id uuid) returns public.adoption_shelter_confirmations
language sql stable security definer set search_path = '' as $$
  select c from public.adoption_evidence_reviews e
  join public.adoption_shelter_confirmations c on c.pet_id = e.pet_id
    and (c.adoption_evidence_review_id = e.id
         or (c.adoption_verification_request_id is not null and c.guardian_id = e.submitted_by))
  where e.id = p_review_id
    and not exists (select 1 from public.pet_adoption_records r
                    where r.pet_id = e.pet_id and r.record_status = 'revoked' and r.revoked_at >= c.created_at)
  order by (c.confirmation_source = 'shelter_reply') desc, c.created_at desc
  limit 1
$$;

-- What is still missing: paperwork_needed | shelter_confirmation_needed | null.
create function private.adoption_proof_gap(p_review_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.adoption_evidence_reviews e
                     join storage.objects f on f.bucket_id = 'adoption-evidence' and f.name = e.evidence_path
                     where e.id = p_review_id) then 'paperwork_needed'
    when (private.adoption_confirmation_for(p_review_id)).id is null then 'shelter_confirmation_needed'
  end
$$;

-------------------------------------------------------------------------------
-- 2. Paperwork for an adoption the shelter records
-------------------------------------------------------------------------------
alter table private.adoption_activations
  add column paperwork_path text,
  add column paperwork_uploaded_by uuid references public.profiles(id) on delete set null,
  add column paperwork_uploaded_at timestamptz,
  add constraint adoption_activations_paperwork_path check (paperwork_path is null or
    (starts_with(paperwork_path, 'shelter/' || shelter_organization_id::text || '/' || id::text || '/')
     and paperwork_path ~ '^shelter/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/){2}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(pdf|jpg|png)$')),
  add constraint adoption_activations_paperwork_at check ((paperwork_path is null) = (paperwork_uploaded_at is null));
create index adoption_activations_paperwork_uploaded_by on private.adoption_activations(paperwork_uploaded_by);
create unique index adoption_activations_paperwork on private.adoption_activations(paperwork_path) where paperwork_path is not null;
comment on column private.adoption_activations.paperwork_path is
  'The adoption paperwork in use: an object in the private bucket adoption-evidence. Set only by set_adoption_paperwork.';

-- Files are at shelter/{organization}/{adoption}/{random id}.{pdf|jpg|png}.
-- Staff of the shelter that recorded the adoption add and open them;
-- administrators open them under the existing policy. Never a Guardian.
create function private.adoption_paperwork_staff(p_name text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.adoption_activations a
    where a.id::text = split_part(p_name, '/', 3) and a.shelter_organization_id::text = split_part(p_name, '/', 2)
      and p_name ~ '^shelter/[^/]+/[^/]+/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(pdf|jpg|png)$'
      and private.cl07_is_shelter_member(a.shelter_organization_id, auth.uid())
      and case p_action
        when 'open' then true
        when 'add' then a.status in ('staged', 'invited', 'conflict')
        -- The file in use stays.
        when 'remove' then a.paperwork_path is distinct from p_name
        else false end)
$$;
-- No update policy: a file is never replaced, moved or overwritten.
create policy adoption_paperwork_staff_add on storage.objects for insert to authenticated
  with check (bucket_id = 'adoption-evidence' and private.adoption_paperwork_staff(name, 'add'));
create policy adoption_paperwork_staff_open on storage.objects for select to authenticated
  using (bucket_id = 'adoption-evidence' and private.adoption_paperwork_staff(name, 'open'));
create policy adoption_paperwork_staff_remove on storage.objects for delete to authenticated
  using (bucket_id = 'adoption-evidence' and private.adoption_paperwork_staff(name, 'remove'));

-- Puts an uploaded file in use. The caller may then remove previous_path.
create function public.set_adoption_paperwork(p_activation_id uuid, p_path text)
returns table(activation_id uuid, paperwork_path text, previous_path text, changed boolean)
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
  perform 1 from public.organizations o where o.id = v_org for share;
  select a.* into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if v_act.status not in ('staged', 'invited', 'conflict') then
    raise exception 'The paperwork can no longer be changed (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;
  if p_path is null or not starts_with(p_path, 'shelter/' || v_org::text || '/' || v_act.id::text || '/')
     or not private.adoption_paperwork_staff(p_path, 'open')
     or not exists (select 1 from storage.objects f where f.bucket_id = 'adoption-evidence' and f.name = p_path) then
    raise exception 'Upload the adoption paperwork first' using errcode = '22023', hint = 'paperwork_not_found';
  end if;
  if v_act.paperwork_path = p_path then
    return query select v_act.id, p_path, null::text, false;
    return;
  end if;
  update private.adoption_activations a
  set paperwork_path = p_path, paperwork_uploaded_by = v_user, paperwork_uploaded_at = clock_timestamp()
  where a.id = v_act.id;
  perform private.cl07_audit(v_user, 'adoption_activation.paperwork_set', v_act.id, 'success',
                             jsonb_build_object('replaced', v_act.paperwork_path is not null));
  return query select v_act.id, p_path, v_act.paperwork_path, true;
end $$;

-- The paperwork of one adoption, for that shelter's staff and administrators.
create function public.adoption_paperwork(p_activation_id uuid)
returns table(activation_id uuid, paperwork_path text, uploaded_at timestamptz, uploaded_by_name text, can_change boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_act private.adoption_activations;
  v_staff boolean;
begin
  select a.* into v_act from private.adoption_activations a where a.id = p_activation_id;
  v_staff := coalesce(private.cl07_is_shelter_member(v_act.shelter_organization_id, auth.uid()), false);
  if v_act.id is null or not (v_staff or coalesce(private.is_platform_admin(), false)) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  return query select v_act.id, v_act.paperwork_path, v_act.paperwork_uploaded_at,
    (select nullif(btrim(f.full_name), '') from public.profiles f where f.id = v_act.paperwork_uploaded_by),
    v_staff and v_act.status in ('staged', 'invited', 'conflict');
end $$;

-- No email, reminder or code goes out before the paperwork is in.
create function private.adoption_invite_needs_paperwork() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.paperwork_path is null then
    raise exception 'Upload the adoption paperwork first' using errcode = '23514', hint = 'paperwork_needed';
  end if;
  return new;
end $$;
create trigger adoption_activations_needs_paperwork before update of status on private.adoption_activations
  for each row when (new.status = 'invited' and old.status = 'staged')
  execute function private.adoption_invite_needs_paperwork();

-------------------------------------------------------------------------------
-- 3. One check for every writer of a verified adoption
-------------------------------------------------------------------------------
create function private.adoption_source_needs_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_gap text;
begin
  v_gap := case new.verification_path
    when 'shelter_record' then (
      select 'paperwork_needed' where not exists (
        select 1 from private.adoption_activations a
        join storage.objects f on f.bucket_id = 'adoption-evidence' and f.name = a.paperwork_path
        where a.id = new.adoption_activation_id))
    when 'administrator_evidence_review' then private.adoption_proof_gap(new.adoption_evidence_review_id)
    -- A confirmation adds to a verified adoption; it never starts one.
    else (select 'paperwork_needed' where not exists (
        select 1 from public.pet_adoption_records r where r.id = new.adoption_record_id
          and (r.created_at < now()
               or exists (select 1 from public.pet_adoption_record_sources s where s.adoption_record_id = r.id))))
  end;
  if v_gap is not null then
    raise exception '%', case v_gap
        when 'paperwork_needed' then 'The adoption paperwork is needed first'
        else 'The shelter''s confirmation is needed first' end
      using errcode = '23514', hint = v_gap;
  end if;
  return new;
end $$;
create trigger pet_adoption_record_sources_needs_proof before insert on public.pet_adoption_record_sources
  for each row execute function private.adoption_source_needs_proof();

-------------------------------------------------------------------------------
-- 4. A shelter's reply is kept as its confirmation
-------------------------------------------------------------------------------
-- Caller holds the pet row lock. Adds the reply to an adoption already
-- verified, otherwise keeps it until the paperwork is approved.
create function private.adoption_keep_reply(
  p_request_id uuid, p_adoption_date date, p_shelter_organization_id uuid, p_recorded_by uuid, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.adoption_verification_requests;
  v_demo boolean;
  v_record uuid;
begin
  select q.* into v_req from public.adoption_verification_requests q where q.id = p_request_id;
  select p.is_demo into v_demo from public.pets p where p.id = v_req.pet_id;
  insert into public.adoption_shelter_confirmations(pet_id, guardian_id, confirmation_source, adoption_verification_request_id,
    shelter_name, shelter_organization_id, confirmed_by, confirmed_at, reported_adoption_date, note, recorded_by, is_demo)
  values (v_req.pet_id, v_req.requested_by, 'shelter_reply', v_req.id, left(btrim(v_req.shelter_name), 200),
    p_shelter_organization_id, left(nullif(btrim(v_req.responder_name), ''), 200),
    coalesce(v_req.responded_at, clock_timestamp()), p_adoption_date, left(nullif(btrim(p_note), ''), 1000), p_recorded_by,
    coalesce(v_demo, false))
  on conflict (adoption_verification_request_id) do nothing;

  select r.id into v_record from public.pet_adoption_records r
  where r.pet_id = v_req.pet_id and r.record_status = 'verified';
  if v_record is not null then
    v_record := private.db1b_record_adoption(v_req.pet_id, 'shelter_confirmation', 'shelter_verified', v_req.id, null,
                  p_adoption_date, v_req.shelter_name, p_recorded_by,
                  case when p_recorded_by is null then coalesce(v_req.responded_at, clock_timestamp()) else clock_timestamp() end);
    if p_shelter_organization_id is not null then
      update public.pet_adoption_records r
      set shelter_organization_id = coalesce(r.shelter_organization_id, p_shelter_organization_id)
      where r.id = v_record;
    end if;
  end if;
  return v_record;
end $$;

-- As IF-05 E2; an approved contact's reply is now kept, not completed.
create or replace function private.db1b_on_adoption_request_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_contact public.approved_shelter_contacts;
  v_review uuid;
  v_is_demo boolean;
begin
  -- Same lock order as the administrator path: the pet first.
  select p.is_demo into v_is_demo from public.pets p where p.id = new.pet_id for update;
  if exists (select 1 from public.pet_adoption_record_sources s where s.adoption_verification_request_id = new.id)
     or exists (select 1 from public.adoption_shelter_confirmations c where c.adoption_verification_request_id = new.id)
     or exists (select 1 from public.shelter_confirmation_reviews r where r.adoption_verification_request_id = new.id) then
    return null;
  end if;
  select c.* into v_contact from public.approved_shelter_contacts c
  where c.id = private.if05_approved_contact(new.shelter_email);
  if v_contact.id is null then
    insert into public.shelter_confirmation_reviews(adoption_verification_request_id, pet_id, shelter_name, shelter_email,
                                                    response_adoption_date, responded_at, is_demo)
    values (new.id, new.pet_id, new.shelter_name, lower(btrim(new.shelter_email)), new.response_adoption_date,
            new.responded_at, coalesce(v_is_demo, false))
    returning id into v_review;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (null, 'shelter_confirmation.queued', 'shelter_confirmation_review', v_review, 'success',
            jsonb_build_object('pet_id', new.pet_id, 'request_id', new.id));
    return null;
  end if;
  perform private.adoption_keep_reply(new.id, new.response_adoption_date, v_contact.shelter_organization_id, null, null);
  return null;
end $$;

-- As IF-05; verify accepts the reply as the shelter's confirmation.
-- adoption_record_id is set only when the adoption was already verified.
create or replace function public.review_shelter_confirmation(
  p_review_id uuid,
  p_decision text,
  p_note text default null,
  p_approve_contact text default null,
  p_shelter_organization_id uuid default null
) returns table(review_status text, adoption_record_id uuid, approved_contact_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := (select auth.uid());
  v_pet_id uuid;
  v_rev public.shelter_confirmation_reviews;
  v_record uuid;
  v_contact uuid;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('verify', 'reject') then
    raise exception 'Decision must be verify or reject' using errcode = '22023';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required to reject a confirmation' using errcode = '22023';
  end if;
  if p_approve_contact is not null and (p_decision <> 'verify' or p_approve_contact not in ('email', 'domain')) then
    raise exception 'A contact can be approved only when verifying, as email or domain' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  select r.pet_id into v_pet_id from public.shelter_confirmation_reviews r where r.id = p_review_id;
  if v_pet_id is null then
    raise exception 'Shelter confirmation not found' using errcode = '42501';
  end if;

  perform 1 from public.pets p where p.id = v_pet_id for update;
  select * into v_rev from public.shelter_confirmation_reviews r where r.id = p_review_id for update;
  if v_rev.review_status <> 'pending' then
    if (p_decision = 'verify' and v_rev.review_status = 'verified')
       or (p_decision = 'reject' and v_rev.review_status = 'rejected') then
      return query select v_rev.review_status, v_rev.adoption_record_id, v_rev.approved_contact_id, false;
      return;
    end if;
    raise exception 'This confirmation has already been reviewed' using errcode = '23514';
  end if;

  if p_decision = 'reject' then
    update public.shelter_confirmation_reviews r
    set review_status = 'rejected', reviewed_by = v_user, reviewed_at = clock_timestamp(), review_note = left(btrim(p_note), 1000)
    where r.id = v_rev.id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_user, 'shelter_confirmation.reject', 'shelter_confirmation_review', v_rev.id, 'success',
            jsonb_build_object('pet_id', v_pet_id));
    return query select 'rejected'::text, null::uuid, null::uuid, true;
    return;
  end if;

  if (select q.requested_by from public.adoption_verification_requests q where q.id = v_rev.adoption_verification_request_id) = v_user then
    raise exception 'Another administrator must decide your own adoption' using errcode = '42501';
  end if;
  if p_approve_contact is not null then
    if coalesce(v_rev.shelter_email, '') = '' then
      raise exception 'This confirmation has no shelter email to approve' using errcode = '23514';
    end if;
    select a.contact_id into v_contact
    from private.if05_approve_contact(p_approve_contact,
           case when p_approve_contact = 'email' then v_rev.shelter_email else split_part(v_rev.shelter_email, '@', 2) end,
           v_rev.shelter_name, p_shelter_organization_id, p_note, v_user) a;
  end if;
  v_record := private.adoption_keep_reply(v_rev.adoption_verification_request_id, v_rev.response_adoption_date,
                                          p_shelter_organization_id, v_user, p_note);
  update public.shelter_confirmation_reviews r
  set review_status = 'verified', reviewed_by = v_user, reviewed_at = clock_timestamp(),
      review_note = left(nullif(btrim(p_note), ''), 1000), approved_contact_id = v_contact, adoption_record_id = v_record
  where r.id = v_rev.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_user, 'shelter_confirmation.verify', 'shelter_confirmation_review', v_rev.id, 'success',
          jsonb_strip_nulls(jsonb_build_object('pet_id', v_pet_id, 'adoption_record_id', v_record,
            'approved_contact_id', v_contact)));
  return query select 'verified'::text, v_record, v_contact, true;
end $$;

-------------------------------------------------------------------------------
-- 5. An administrator records the shelter's confirmation
-------------------------------------------------------------------------------
create function public.platform_record_shelter_confirmation(
  p_evidence_review_id uuid,
  p_method text,
  p_confirmed_by text,
  p_confirmed_at timestamptz,
  p_note text,
  p_adoption_date date default null,
  p_shelter_organization_id uuid default null
) returns table(confirmation_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_rev public.adoption_evidence_reviews;
  v_by text := btrim(p_confirmed_by);
  v_note text := btrim(p_note);
  v_pet uuid;
  v_id uuid;
begin
  perform private.cl04_require_admin();
  if p_method is null or p_method not in ('email', 'phone', 'in_person', 'website_or_social') then
    raise exception 'Choose how the shelter confirmed' using errcode = '22023';
  end if;
  if coalesce(v_by, '') = '' or char_length(v_by) > 200 then
    raise exception 'Enter who at the shelter confirmed, in up to 200 characters' using errcode = '22023';
  end if;
  if coalesce(v_note, '') = '' or char_length(v_note) > 1000 then
    raise exception 'A note is required, in up to 1000 characters' using errcode = '22023';
  end if;
  if p_confirmed_at is null or p_confirmed_at > now() + interval '5 minutes' then
    raise exception 'Enter when the shelter confirmed, not a future time' using errcode = '22023';
  end if;
  if p_adoption_date > current_date then
    raise exception 'The adoption date cannot be in the future' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  select e.pet_id into v_pet from public.adoption_evidence_reviews e where e.id = p_evidence_review_id;
  if v_pet is null then
    raise exception 'Evidence review not found' using errcode = 'P0002';
  end if;
  perform 1 from public.pets p where p.id = v_pet for update;
  select e.* into v_rev from public.adoption_evidence_reviews e where e.id = p_evidence_review_id for update;
  select c.id into v_id from public.adoption_shelter_confirmations c where c.adoption_evidence_review_id = v_rev.id;
  if v_id is not null then
    return query select v_id, false;
    return;
  end if;
  if v_rev.review_status <> 'pending' then
    raise exception 'This evidence has already been reviewed' using errcode = '23514';
  end if;
  if v_rev.submitted_by = v_user then
    raise exception 'Another administrator must decide your own adoption' using errcode = '42501';
  end if;
  insert into public.adoption_shelter_confirmations(pet_id, guardian_id, confirmation_source, adoption_evidence_review_id,
    shelter_name, shelter_organization_id, confirmed_by, method, confirmed_at, reported_adoption_date, note, recorded_by, is_demo)
  values (v_rev.pet_id, v_rev.submitted_by, 'recorded_by_admin', v_rev.id, v_rev.shelter_name, p_shelter_organization_id,
    v_by, p_method, p_confirmed_at, p_adoption_date, v_note, v_user, v_rev.is_demo)
  returning id into v_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_user, 'shelter_confirmation.recorded', 'adoption_evidence_review', v_rev.id, 'success',
          jsonb_build_object('pet_id', v_rev.pet_id, 'confirmation_id', v_id, 'method', p_method));
  return query select v_id, true;
end $$;

-- What each pending paperwork review has and still needs.
create function public.platform_adoption_proof(p_review_ids uuid[])
returns table(review_id uuid, missing text, confirmation_source text, confirmed_shelter_name text, confirmed_by text,
              method text, confirmed_at timestamptz, reported_adoption_date date, note text, shelter_name_matches boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select e.id, private.adoption_proof_gap(e.id), c.confirmation_source, c.shelter_name, c.confirmed_by, c.method,
         c.confirmed_at, c.reported_adoption_date, c.note,
         case when c.id is not null then private.same_shelter_name(c.shelter_name, e.shelter_name) end
  from public.adoption_evidence_reviews e
  left join lateral private.adoption_confirmation_for(e.id) c on true
  where e.id = any(p_review_ids[1:100]);
end $$;

create function private.same_shelter_name(p_a text, p_b text) returns boolean
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(p_a), '[^[:alnum:]]', '', 'g') = regexp_replace(lower(p_b), '[^[:alnum:]]', '', 'g')
$$;

-------------------------------------------------------------------------------
-- 6. Paperwork: submitted with a file, approved with a confirmation
-------------------------------------------------------------------------------
create or replace function public.submit_adoption_evidence(
  p_pet_id uuid,
  p_shelter_name text,
  p_evidence_kind text,
  p_claimed_adoption_date date default null,
  p_evidence_path text default null,
  p_note text default null
) returns table(evidence_review_id uuid, review_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet public.pets;
  v_guardianship uuid;
  v_pending public.adoption_evidence_reviews;
  v_path text := nullif(btrim(p_evidence_path), '');
  v_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if coalesce(btrim(p_shelter_name), '') = '' then
    raise exception 'Shelter or rescue name is required' using errcode = '22023';
  end if;
  if p_evidence_kind is null or p_evidence_kind not in
     ('adoption_contract', 'adoption_receipt', 'shelter_letter', 'microchip_transfer', 'other') then
    raise exception 'Unknown evidence kind' using errcode = '22023';
  end if;
  if p_claimed_adoption_date is not null and p_claimed_adoption_date > current_date then
    raise exception 'The adoption date cannot be in the future' using errcode = '22023';
  end if;
  if v_path is not null and (split_part(v_path, '/', 1) <> v_user::text or v_path like '%..%'
                             or char_length(v_path) > 500 or split_part(v_path, '/', 2) = '') then
    raise exception 'The evidence file must be in your own adoption-evidence folder' using errcode = '22023';
  end if;
  if not private.is_active_guardian(p_pet_id, v_user, array['primary']) then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;

  select * into v_pet from public.pets p where p.id = p_pet_id for update;
  select g.id into v_guardianship from public.guardianships g
  where g.pet_id = p_pet_id and g.guardian_id = v_user and g.relationship = 'primary'
    and g.status = 'active' and g.ended_at is null;
  if v_guardianship is null then
    raise exception 'Primary Guardian authority is required' using errcode = '42501';
  end if;
  if exists (select 1 from public.pet_adoption_records r where r.pet_id = p_pet_id and r.record_status = 'verified') then
    raise exception 'This adoption is already verified' using errcode = '23514';
  end if;

  select * into v_pending from public.adoption_evidence_reviews e
  where e.pet_id = p_pet_id and e.review_status = 'pending' for update;
  if v_pending.id is not null then
    if v_pending.shelter_name = btrim(p_shelter_name) and v_pending.evidence_kind = p_evidence_kind
       and v_pending.claimed_adoption_date is not distinct from p_claimed_adoption_date
       and v_pending.evidence_path is not distinct from v_path then
      return query select v_pending.id, v_pending.review_status, false;
      return;
    end if;
    raise exception 'Adoption evidence is already awaiting review' using errcode = '23505';
  end if;
  if v_path is null
     or not exists (select 1 from storage.objects f where f.bucket_id = 'adoption-evidence' and f.name = v_path) then
    raise exception 'Upload the adoption paperwork first' using errcode = '22023', hint = 'paperwork_needed';
  end if;

  insert into public.adoption_evidence_reviews(pet_id, submitted_by, submitter_guardianship_id, shelter_name,
                                               claimed_adoption_date, evidence_kind, evidence_path, guardian_note, is_demo)
  values (p_pet_id, v_user, v_guardianship, btrim(p_shelter_name), p_claimed_adoption_date, p_evidence_kind, v_path,
          left(nullif(btrim(p_note), ''), 1000), v_pet.is_demo)
  returning id into v_id;
  perform private.db1b_log_pet_event(p_pet_id, 'adoption_evidence_submitted', v_user, 'guardian', v_guardianship, v_id,
                                     null, p_evidence_kind, null);
  return query select v_id, 'pending'::text, true;
end $$;

create or replace function public.review_adoption_evidence(
  p_evidence_review_id uuid,
  p_decision text,
  p_adoption_date date default null,
  p_note text default null,
  p_shelter_organization_id uuid default null
) returns table(review_status text, adoption_record_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_pet_id uuid;
  v_rev public.adoption_evidence_reviews;
  v_conf public.adoption_shelter_confirmations;
  v_gap text;
  v_date date;
  v_org uuid;
  v_record uuid;
begin
  if v_user is null or not private.is_platform_admin() then
    raise exception 'Administrator authority is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('verify', 'reject') then
    raise exception 'Decision must be verify or reject' using errcode = '22023';
  end if;
  if p_decision = 'reject' and coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required to reject evidence' using errcode = '22023';
  end if;
  if p_adoption_date is not null and p_adoption_date > current_date then
    raise exception 'The adoption date cannot be in the future' using errcode = '22023';
  end if;
  if p_shelter_organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = p_shelter_organization_id) then
    raise exception 'Shelter organization not found' using errcode = '23503';
  end if;
  select e.pet_id into v_pet_id from public.adoption_evidence_reviews e where e.id = p_evidence_review_id;
  if v_pet_id is null then
    raise exception 'Evidence review not found' using errcode = '42501';
  end if;

  perform 1 from public.pets p where p.id = v_pet_id for update;
  select * into v_rev from public.adoption_evidence_reviews e where e.id = p_evidence_review_id for update;
  if v_rev.review_status <> 'pending' then
    if (p_decision = 'verify' and v_rev.review_status = 'verified')
       or (p_decision = 'reject' and v_rev.review_status = 'rejected') then
      return query select v_rev.review_status, v_rev.adoption_record_id, false;
      return;
    end if;
    raise exception 'This evidence has already been reviewed' using errcode = '23514';
  end if;

  if p_decision = 'reject' then
    update public.adoption_evidence_reviews e
    set review_status = 'rejected', reviewed_by = v_user, reviewed_at = clock_timestamp(), review_note = left(btrim(p_note), 1000)
    where e.id = v_rev.id;
    perform private.db1b_log_pet_event(v_pet_id, 'adoption_evidence_reviewed', v_user, 'platform_admin', null, v_rev.id,
                                       'pending', 'rejected', btrim(p_note));
    return query select 'rejected'::text, null::uuid, true;
    return;
  end if;

  if v_rev.submitted_by = v_user then
    raise exception 'Another administrator must decide your own adoption' using errcode = '42501';
  end if;
  v_gap := private.adoption_proof_gap(v_rev.id);
  if v_gap is not null then
    raise exception '%', case v_gap when 'paperwork_needed' then 'The adoption paperwork is needed first'
                                    else 'The shelter''s confirmation is needed first' end
      using errcode = '23514', hint = v_gap;
  end if;
  v_conf := private.adoption_confirmation_for(v_rev.id);
  if not private.same_shelter_name(v_conf.shelter_name, v_rev.shelter_name) and coalesce(btrim(p_note), '') = '' then
    raise exception 'The paperwork and the confirmation name different shelters. Add a note to approve'
      using errcode = '23514', hint = 'shelter_name_differs';
  end if;

  v_date := coalesce(p_adoption_date, v_rev.claimed_adoption_date);
  v_org := coalesce(p_shelter_organization_id, v_conf.shelter_organization_id);
  v_record := private.db1b_record_adoption(v_pet_id, 'administrator_evidence_review', 'platform_admin', null, v_rev.id,
                                           v_date, v_rev.shelter_name, v_user, clock_timestamp());
  -- The confirmation is the second source, unless it is on the record already.
  if v_conf.adoption_verification_request_id is null
     or not exists (select 1 from public.pet_adoption_record_sources s
                    where s.adoption_verification_request_id = v_conf.adoption_verification_request_id) then
    perform private.db1b_record_adoption(v_pet_id, 'shelter_confirmation',
      case v_conf.confirmation_source when 'shelter_reply' then 'shelter_verified' else 'platform_admin' end,
      v_conf.adoption_verification_request_id, null, v_conf.reported_adoption_date, v_conf.shelter_name,
      v_conf.recorded_by, v_conf.confirmed_at);
  end if;
  if v_org is not null then
    update public.pet_adoption_records r
    set shelter_organization_id = coalesce(r.shelter_organization_id, v_org)
    where r.id = v_record;
  end if;
  update public.adoption_evidence_reviews e
  set review_status = 'verified', reviewed_by = v_user, reviewed_at = clock_timestamp(),
      review_note = left(nullif(btrim(p_note), ''), 1000), verified_adoption_date = v_date,
      shelter_organization_id = v_org, adoption_record_id = v_record
  where e.id = v_rev.id;
  perform private.db1b_log_pet_event(v_pet_id, 'adoption_evidence_reviewed', v_user, 'platform_admin', null, v_rev.id,
                                     'pending', 'verified', nullif(btrim(p_note), ''));
  return query select 'verified'::text, v_record, true;
end $$;

-- As the confirmation queue, and a Guardian whose shelter confirmed stays
-- listed until the paperwork is approved.
create or replace function public.platform_adoption_confirmations()
returns table(
  request_id uuid,
  pet_name text,
  guardian_name text,
  guardian_email text,
  shelter_name text,
  shelter_contact_name text,
  shelter_email text,
  shelter_phone text,
  shelter_website text,
  approximate_adoption_date date,
  requested_at timestamptz,
  request_status text,
  contacted_at timestamptz,
  contact_method text,
  contact_note text,
  reply_review_pending boolean,
  evidence_review_pending boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with latest as (
    select distinct on (q.pet_id) q.*
    from public.adoption_verification_requests q
    order by q.pet_id, q.created_at desc, q.id
  )
  select q.id, p.name, nullif(btrim(g.full_name), ''), u.email::text,
         q.shelter_name, q.shelter_contact_name, q.shelter_email, q.shelter_phone,
         q.shelter_website_or_social, q.approximate_adoption_date, q.created_at,
         q.status::text,
         (c.context ->> 'contacted_at')::timestamptz, c.context ->> 'method', c.context ->> 'note',
         s.id is not null, e.id is not null
  from latest q
  join public.pets p on p.id = q.pet_id
  left join public.profiles g on g.id = q.requested_by
  left join auth.users u on u.id = q.requested_by
  left join public.shelter_confirmation_reviews s
    on s.adoption_verification_request_id = q.id and s.review_status = 'pending'
  left join public.adoption_evidence_reviews e
    on e.pet_id = q.pet_id and e.review_status = 'pending'
  left join lateral (
    select a.context from private.audit_events a
    where a.action = 'adoption_verification_shelter_contacted' and a.target_id = q.id
    order by a.created_at desc, a.id desc
    limit 1
  ) c on true
  where not p.is_demo
    and private.is_active_guardian(q.pet_id, q.requested_by, array['primary'])
    and (
      s.id is not null
      or ((q.status in ('submitted', 'delivery_pending', 'sent', 'viewed',
                        'more_information_requested', 'delivery_failed', 'expired')
           or exists (select 1 from public.adoption_shelter_confirmations k
                      where k.adoption_verification_request_id = q.id
                        and not exists (select 1 from public.pet_adoption_records r
                                        where r.pet_id = q.pet_id and r.revoked_at >= k.created_at)))
          and not exists (select 1 from public.pet_adoption_records r
                          where r.pet_id = q.pet_id and r.record_status = 'verified'))
    )
  order by q.created_at, q.id
  limit 200;
end $$;

-------------------------------------------------------------------------------
-- 7. Grants
-------------------------------------------------------------------------------
revoke all on function private.adoption_confirmation_for(uuid), private.adoption_proof_gap(uuid),
  private.adoption_invite_needs_paperwork(), private.adoption_source_needs_proof(),
  private.adoption_keep_reply(uuid, date, uuid, uuid, text), private.same_shelter_name(text, text),
  private.adoption_paperwork_staff(text, text) from public, anon, authenticated;
-- Storage policies run as the caller.
grant execute on function private.adoption_paperwork_staff(text, text) to authenticated;
revoke all on function public.set_adoption_paperwork(uuid, text), public.adoption_paperwork(uuid),
  public.platform_record_shelter_confirmation(uuid, text, text, timestamptz, text, date, uuid),
  public.platform_adoption_proof(uuid[]) from public, anon;
grant execute on function public.set_adoption_paperwork(uuid, text), public.adoption_paperwork(uuid),
  public.platform_record_shelter_confirmation(uuid, text, text, timestamptz, text, date, uuid),
  public.platform_adoption_proof(uuid[]) to authenticated;
comment on function public.set_adoption_paperwork(uuid, text) is
  '#607: active staff of the shelter that recorded an adoption put its uploaded paperwork in use. Needed before the Guardian is invited.';
comment on function public.adoption_paperwork(uuid) is
  '#607: the paperwork of one shelter-recorded adoption, for that shelter''s active staff and platform administrators.';
comment on function public.platform_record_shelter_confirmation(uuid, text, text, timestamptz, text, date, uuid) is
  '#607: an administrator records that the shelter confirmed a Guardian''s adoption: how, who, when and a note.';
comment on function public.platform_adoption_proof(uuid[]) is
  '#607: for paperwork reviews, the shelter confirmation that counts and what is still missing. Administrators only.';

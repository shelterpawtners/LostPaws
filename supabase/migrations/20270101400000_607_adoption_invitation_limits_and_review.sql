-- #607: adoption invitation limits, review decisions and retention.
--   1. Invitation email: a daily total per shelter, five attempts per email, the
--      same link when a result was never recorded, and a way to stop email.
--   2. Names used in email cannot hold a web address.
--   3. An emailed invitation accepted from a different email address waits for
--      platform review, and an administrator can now decide a review.
--   4. Retention runs on its own function, and covers withdrawn pets.
--   5. Adoptable ends when certified facts change.
--   6. A business's city and ZIP code show once its address is confirmed.
--   7. The public card says whether the pet was adopted, not only certified.
-- Forward-only. Undo: a new migration restoring the earlier function bodies.

-------------------------------------------------------------------------------
-- 1. Invitation email
-------------------------------------------------------------------------------
-- Digests only: the address itself is never kept here.
create table private.adoption_email_optouts (
  email_digest text primary key check (email_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
comment on table private.adoption_email_optouts is
  'Addresses (SHA-256) that asked for no more adoption invitation email. Kept so the request is honored.';
-- Which address each emailed link went to. A corrected adoption keeps its links
-- apart, so an old recipient never answers for the new one.
create table private.adoption_email_links (
  token_digest text primary key check (token_digest ~ '^[0-9a-f]{64}$'),
  email_digest text not null check (email_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
comment on table private.adoption_email_links is
  'Emailed invitation links and the address each went to, as SHA-256 digests. Removed after a year.';
create index adoption_email_links_created_at on private.adoption_email_links(created_at);
alter table private.adoption_email_optouts enable row level security;
alter table private.adoption_email_links enable row level security;
revoke all on table private.adoption_email_optouts, private.adoption_email_links from public, anon, authenticated;

create index audit_events_adoption_email_queued_idx on private.audit_events(created_at)
  where action in ('adoption_activation.invitation_queued', 'adoption_activation.invitation_requeued',
                   'adoption_activation.reminder_queued');

-- Tunable by migration.
create function private.adoption_daily_email_limit() returns integer
language sql immutable set search_path = '' as $$ select 50 $$;

create function private.adoption_email_digest(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(convert_to(lower(btrim(p_email)), 'UTF8'), 'sha256'), 'hex')
$$;

create function private.adoption_email_opted_out(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.adoption_email_optouts o where o.email_digest = private.adoption_email_digest(p_email))
$$;

create function private.assert_adoption_email_allowed(p_org uuid, p_email text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.adoption_email_opted_out(p_email) then
    raise exception 'This person asked us not to email them. Give them a sign-up code instead'
      using errcode = '23514', hint = 'email_opted_out';
  end if;
  -- One shelter's sends queue one after another, so the count holds.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('adoption_email:' || p_org::text, 0));
  if (select count(*) from private.audit_events e
      join private.adoption_activations a on a.id = e.target_id
      where e.action in ('adoption_activation.invitation_queued', 'adoption_activation.invitation_requeued',
                         'adoption_activation.reminder_queued')
        and e.created_at > now() - interval '24 hours'
        and a.shelter_organization_id = p_org) >= private.adoption_daily_email_limit() then
    raise exception 'Your shelter reached today''s limit for invitation emails. Try again tomorrow, or give a sign-up code'
      using errcode = '23514', hint = 'daily_email_limit';
  end if;
end $$;

-- As CL-07, with the checks above before anything is queued.
create or replace function public.send_adoption_activation(p_activation_id uuid)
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
    perform private.assert_adoption_email_allowed(v_org, v_act.adopter_email);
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
    perform private.assert_adoption_email_allowed(v_org, v_act.adopter_email);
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
    perform private.assert_adoption_email_allowed(v_org, v_act.adopter_email);
    insert into private.adoption_activation_deliveries(activation_id, delivery_kind, requested_by)
    values (v_act.id, 'reminder', v_user);
    perform private.cl07_audit(v_user, 'adoption_activation.reminder_queued', v_act.id, 'success', '{}'::jsonb);
    return query select v_act.id, v_act.status, 'reminder'::text, true;
    return;
  end if;
  -- At most one reminder.
  return query select v_act.id, v_act.status, 'reminder'::text, false;
end $$;

-- The raw link of an attempt whose result was never recorded.
create function private.open_adoption_link(p_token_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_plain text;
begin
  select extensions.pgp_sym_decrypt(t.sealed_code, private.offer_code_key()) into v_plain
  from private.secure_tokens t
  where t.id = p_token_id and t.purpose = 'adoption_activation' and t.sealed_code is not null;
  return case when v_plain like p_token_id::text || ':%' then substr(v_plain, 38) end;
exception when external_routine_invocation_exception then
  return null;
end $$;

-- As S1, with the attempt limit, the same link after an unknown result, and one
-- live link per email otherwise.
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
  -- Five attempts, whether or not a result was ever recorded. The last link
  -- stays valid: the email may have arrived.
  update private.adoption_activation_deliveries d
  set status = 'failed', lease_token = null, lease_expires_at = null,
      last_error_code = coalesce(d.last_error_code, 'result_unknown')
  where d.status = 'pending' and d.attempt_count >= private.cl07_max_delivery_attempts()
    and (d.lease_expires_at is null or d.lease_expires_at <= now());
  -- An address that asked for no more email gets none, also when it asked after
  -- the email was queued.
  update private.adoption_activation_deliveries d
  set status = 'failed', lease_token = null, lease_expires_at = null, last_error_code = 'email_opted_out'
  from private.adoption_activations a
  where a.id = d.activation_id and d.status = 'pending' and (d.lease_expires_at is null or d.lease_expires_at <= now())
    and private.adoption_email_opted_out(a.adopter_email);

  for v_row in
    select d.id as delivery_id, d.delivery_kind, d.attempt_count, d.token_id, a.id as activation_id, a.adopter_email,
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
    v_lease := gen_random_uuid();
    -- The last attempt ended with no recorded result, so its email may have
    -- arrived: send the same link again, which the provider can de-duplicate.
    v_token := null;
    v_raw := null;
    select t.id, t.expires_at, private.open_adoption_link(t.id) into v_token, v_expires, v_raw
    from private.secure_tokens t
    where t.id = v_row.token_id and t.used_at is null and t.revoked_at is null and t.expires_at > clock_timestamp();
    if v_raw is null then
      update private.secure_tokens t set revoked_at = clock_timestamp(), sealed_code = null
      where t.id = v_row.token_id and t.used_at is null and t.revoked_at is null;
      v_raw := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
      -- An invitation runs its full window from delivery, also when a sign-up
      -- code started an earlier one.
      v_expires := case when v_row.delivery_kind = 'reminder' then coalesce(v_row.act_expires, clock_timestamp() + private.cl07_invitation_ttl())
                        else clock_timestamp() + private.cl07_invitation_ttl() end;
      v_token := gen_random_uuid();
      insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, sealed_code)
      values (v_token, 'adoption_activation', private.cl07_token_digest(v_raw), 'adoption_activation', v_row.activation_id, v_expires,
              private.seal_offer_code(v_token, v_raw));
      insert into private.adoption_email_links(token_digest, email_digest)
      values (private.cl07_token_digest(v_raw), private.adoption_email_digest(v_row.adopter_email));
    end if;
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

-- As S1; a recorded result also drops the sealed copy of the link.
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
  -- The result is known, so the link no longer has to be repeatable.
  update private.secure_tokens t set sealed_code = null where t.id = v_d.token_id;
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

-- The "stop emailing me" link in every invitation. No sign-in: holding the link
-- is the proof. It works after the invitation closed, and more than once.
create function public.stop_adoption_invitation_email(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  select l.email_digest into v_email from private.adoption_email_links l
  where l.token_digest = private.cl07_token_digest(p_token);
  if v_email is null then
    return 'unavailable';
  end if;
  insert into private.adoption_email_optouts(email_digest) values (v_email) on conflict do nothing;
  if found then
    perform private.cl07_audit(null, 'adoption_activation.email_stopped', null, 'success', '{}'::jsonb);
  end if;
  return 'stopped';
end $$;

-------------------------------------------------------------------------------
-- 2. Names used in email
-------------------------------------------------------------------------------
create function private.has_web_address(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_text ~* '(://|www\.|@|[a-z0-9-]+\.[a-z]{2,}/|[a-z0-9-]{2,}\.(com|net|org|info|biz|io|co|us|uk|ca|ru|cn|app|dev|xyz|shop|store|site|online|link|top|club|live|click|page|vip|me|ly|gg)([^a-z]|$))', false)
$$;

create function private.adoption_names_plain() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.has_web_address(new.pet_name) then
    raise exception 'The pet''s name cannot contain a web or email address' using errcode = '22023', hint = 'plain_name';
  end if;
  if tg_table_name = 'adoption_activations' then
    if private.has_web_address(new.adopter_name) then
      raise exception 'The adopter''s name cannot contain a web or email address' using errcode = '22023', hint = 'plain_name';
    end if;
  end if;
  return new;
end $$;
create trigger adoption_activations_names_plain before insert or update of pet_name, adopter_name on private.adoption_activations
  for each row execute function private.adoption_names_plain();
create trigger shelter_pets_names_plain before insert or update of pet_name on private.shelter_pets
  for each row execute function private.adoption_names_plain();

-------------------------------------------------------------------------------
-- 3. Platform review of an acceptance
-------------------------------------------------------------------------------
alter table private.adoption_activations
  add column review_cleared_user uuid references public.profiles(id) on delete set null,
  add column reviewed_by uuid references public.profiles(id) on delete set null,
  add column reviewed_at timestamptz;
comment on column private.adoption_activations.review_cleared_user is
  'The person an administrator allowed to accept this adoption after a review. Only the checks on who accepts are skipped for them.';
create index adoption_activations_review_cleared_user on private.adoption_activations(review_cleared_user);
create index adoption_activations_reviewed_by on private.adoption_activations(reviewed_by);
alter table private.adoption_activations drop constraint adoption_activations_conflict_reason_check;
alter table private.adoption_activations add constraint adoption_activations_conflict_reason_check
  check (conflict_reason is null or conflict_reason in
    ('existing_external_id', 'other_guardian', 'recorder_is_invitee', 'shelter_member', 'email_mismatch'));

-- As before, plus: an emailed link needs the confirmed address it was sent to.
-- A sign-up code is handed over in person, so it does not.
drop function private.adoption_accept_review_reason(private.adoption_activations, uuid);
create function private.adoption_accept_review_reason(p_act private.adoption_activations, p_user uuid, p_token_id uuid) returns text
language sql stable set search_path = '' as $$
  select case
    when p_act.review_cleared_user = p_user then null
    when p_act.created_by = p_user then 'recorder_is_invitee'
    when exists (select 1 from public.organization_memberships m
                 where m.organization_id = p_act.shelter_organization_id and m.user_id = p_user) then 'shelter_member'
    when p_act.signup_code_token_id is distinct from p_token_id
         and not exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null
                           and lower(u.email) = p_act.adopter_email) then 'email_mismatch'
  end
$$;

-- As before, with the token passed to the review rule.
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

  v_conflict := private.adoption_accept_review_reason(v_act, v_user, v_tok.id);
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

-- An administrator's decision on an adoption that waits because of who accepted
-- it. approve reopens the same link or code for that person; decline closes the
-- adoption and the shelter can name a Guardian again. Duplicate pets
-- (existing_external_id, other_guardian) are not decided here.
create function public.platform_review_adoption_activation(p_activation_id uuid, p_decision text, p_note text)
returns table(activation_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_act private.adoption_activations;
  v_note text := left(btrim(p_note), 1000);
  v_expires timestamptz := clock_timestamp() + private.cl07_invitation_ttl();
begin
  if v_user is null or not coalesce(private.is_platform_admin(), false) then
    raise exception 'Platform administrator access is required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approve', 'decline') then
    raise exception 'Choose approve or decline' using errcode = '22023';
  end if;
  if coalesce(v_note, '') = '' then
    raise exception 'A note is required' using errcode = '22023';
  end if;
  perform 1 from private.shelter_pets s
  where s.id = (select a.shelter_pet_id from private.adoption_activations a where a.id = p_activation_id) for update;
  select a.* into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if v_act.id is null then
    raise exception 'Adoption not found' using errcode = 'P0002';
  end if;
  if v_act.status <> 'conflict' or v_act.conflict_reason not in ('recorder_is_invitee', 'shelter_member', 'email_mismatch')
     or v_act.responded_by is null then
    raise exception 'This adoption is not waiting for this decision' using errcode = '23514', hint = v_act.status;
  end if;
  if v_act.responded_by = v_user then
    raise exception 'Another administrator must decide your own adoption' using errcode = '42501';
  end if;

  if p_decision = 'approve' then
    update private.adoption_activations a
    set status = 'invited', conflict_reason = null, conflict_at = null, review_cleared_user = v_act.responded_by,
        responded_by = null, responded_at = null, responder_account_email = null, expires_at = v_expires,
        reviewed_by = v_user, reviewed_at = clock_timestamp()
    where a.id = v_act.id;
    -- The link or code that person used.
    update private.secure_tokens t set used_at = null, expires_at = v_expires
    where t.id = (select x.id from private.secure_tokens x
                  where x.purpose = 'adoption_activation' and x.target_id = v_act.id and x.used_at is not null
                  order by x.used_at desc limit 1);
  else
    update private.adoption_activations a
    set status = 'withdrawn', conflict_reason = null, conflict_at = null, withdrawn_by = v_user,
        withdrawn_at = clock_timestamp(), withdraw_reason = v_note, reviewed_by = v_user, reviewed_at = clock_timestamp()
    where a.id = v_act.id;
  end if;
  perform private.cl07_audit(v_user, 'adoption_activation.review_' || p_decision, v_act.id, 'success',
    jsonb_build_object('reason', v_act.conflict_reason, 'note', v_note));
  return query select v_act.id, case when p_decision = 'approve' then 'invited' else 'withdrawn' end;
end $$;

-------------------------------------------------------------------------------
-- 4. Retention
-------------------------------------------------------------------------------
-- The body of CL-07's purge, plus withdrawn pets. No caller check here, so a
-- database schedule can run it without the email worker.
create function private.run_adoption_retention()
returns table(expired_count integer, purged_count integer, contact_cleared_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_expired integer := 0;
  v_purged integer := 0;
  v_cleared integer := 0;
begin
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

  -- A withdrawn pet's microchip goes too, also when no Guardian was ever named.
  update private.shelter_pets s set microchip_number = null
  where s.custody_status = 'withdrawn' and s.custody_ended_at <= now() - private.cl07_retention()
    and s.microchip_number is not null;
  delete from private.adoption_email_links l where l.created_at <= now() - interval '1 year';

  return query select v_expired, v_purged, v_cleared;
end $$;

create or replace function public.purge_adoption_activations()
returns table(expired_count integer, purged_count integer, contact_cleared_count integer)
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user <> 'service_role'
     and not coalesce(private.is_platform_admin(), false) then
    raise exception 'Service role or administrator authority is required' using errcode = '42501';
  end if;
  return query select r.expired_count, r.purged_count, r.contact_cleared_count from private.run_adoption_retention() r;
end $$;

-- Daily, where pg_cron is enabled. Enabling it is a separate project setting;
-- after that, run the same cron.schedule call once.
do $$ begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    execute $cron$ select cron.schedule('adoption-retention', '17 7 * * *', 'select private.run_adoption_retention()') $cron$;
  end if;
end $$;

-- Contact data cleared with an adoption clears the shelter's copy of the
-- microchip, for a withdrawn pet as well.
create or replace function private.s1_clear_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.shelter_pets s set microchip_number = null
  where s.id = new.shelter_pet_id and s.custody_status in ('adopted', 'withdrawn');
  return null;
end $$;

-------------------------------------------------------------------------------
-- 5. Adoptable needs the current facts certified
-------------------------------------------------------------------------------
create function private.s1_adoptable_needs_current_facts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.adoptable_at := null;
  new.adoptable_by := null;
  perform private.s1_audit(auth.uid(), 'not_adoptable', new.id, jsonb_build_object('reason', 'facts_changed'));
  return new;
end $$;
create trigger shelter_pets_adoptable_current before update of facts_revision on private.shelter_pets
  for each row when (new.facts_revision > old.facts_revision and new.adoptable_at is not null)
  execute function private.s1_adoptable_needs_current_facts();

-------------------------------------------------------------------------------
-- 6. City and ZIP code after the address is confirmed
-------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.public_partner_profile_details(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'business_name', o.public_name,
    'logo_path', private.public_business_logo_path(o.id, o.logo_path),
    'description', p.public_description,
    'about', p.public_about,
    'website_url', o.website_url,
    'public_email', o.public_email,
    'public_phone', o.public_phone,
    'booking_url', p.public_booking_url,
    'order_url', p.public_order_url,
    'service_area', p.public_service_area,
    'business_model', p.business_model,
    'participation_state', private.partner_participation_state(o.id),
    'impact', private.public_partner_impact_summary(o.id),
    'social_links', coalesce((
      select jsonb_agg(jsonb_build_object('platform', s.platform, 'url', s.url, 'label', s.label))
      from public.organization_social_links s
      where s.organization_id = o.id
    ), '[]'::jsonb),
    'locations', coalesce((
      select jsonb_agg(jsonb_build_object('city', case when l.address_confirmed_at is not null then l.city end, 'state', l.state_province,
        'postal', case when l.address_confirmed_at is not null then l.postal_code end,
        'street', case when private.sa1_is_shop_address(l) then l.street_address_1 end,
        'street2', case when private.sa1_is_shop_address(l) then l.street_address_2 end)
        order by l.is_primary desc, l.created_at, l.id)
      from public.organization_locations l
      where l.organization_id = o.id
    ), '[]'::jsonb),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object('day', h.day_of_week, 'opens', h.opens_at, 'closes', h.closes_at, 'closed', h.is_closed))
      from public.organization_business_hours h
      where h.organization_id = o.id
    ), '[]'::jsonb)
  )
  from public.organization_partner_profiles p
  join public.organizations o on o.id = p.organization_id
  where p.organization_id = p_organization_id
    and p.publication_status = 'published'
    and o.is_demo = false
    and o.status = 'active'
$function$;

CREATE OR REPLACE FUNCTION public.public_partner_directory(p_category text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_mode text DEFAULT NULL::text, p_species text DEFAULT NULL::text)
 RETURNS TABLE(organization_id uuid, business_name text, description text, city text, state text, business_model text, participation_state text, logo_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    o.id,
    o.public_name,
    p.public_description,
    case when l.address_confirmed_at is not null then l.city end,
    l.state_province,
    p.business_model,
    private.partner_participation_state(o.id),
    private.public_business_logo_path(o.id, o.logo_path)
  from public.organization_partner_profiles p
  join public.organizations o on o.id = p.organization_id
  left join public.organization_locations l on l.organization_id = o.id and l.is_primary
  where p.publication_status = 'published'
    and o.is_demo = false
    and o.status = 'active'
    and (p_state is null or lower(l.state_province) = lower(p_state))
    and (p_city is null or (l.address_confirmed_at is not null and lower(l.city) = lower(p_city)))
    and (p_mode is null or p.business_model = p_mode)
    and (p_species is null or p_species = any(p.species_served))
    and (
      p_category is null
      or exists (
        select 1
        from public.organization_categories oc
        join public.partner_categories c on c.id = oc.category_id
        where oc.organization_id = o.id
          and lower(c.label) = lower(p_category)
      )
    )
  order by o.public_name
  limit 100
$function$;

-------------------------------------------------------------------------------
-- 7. The public card says whether the pet was adopted
-------------------------------------------------------------------------------
-- As 20261231530000, plus adopted: false while the pet is still in the shelter.
drop function public.public_sheltercard(text);
create function public.public_sheltercard(p_ref text)
returns table(status text, certificate_code text, shelter_name text, issued_on date,
              pet_name text, species text, breed text, adopted boolean)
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
    return query select 'unknown'::text, null::text, null::text, null::date, null::text, null::text, null::text, null::boolean;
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
    v_pet.name, v_pet.species, v_pet.breed, v_cert.adoption_record_id is not null;
end $$;
revoke all on function public.public_sheltercard(text) from public;
grant execute on function public.public_sheltercard(text) to anon, authenticated;
comment on function public.public_sheltercard(text) is
  'ShelterCARD public pet page (#610 P1b): the card check, whether the pet was adopted, and pet name, species and breed. Never Guardian, photo, location, identifiers, health or offer activity. Attempt-limited.';

-------------------------------------------------------------------------------
-- 8. Grants and notes
-------------------------------------------------------------------------------
-- Corrects the 20261231510000 header, which says no API role can read the key.
comment on function private.offer_code_key() is
  'The Vault key for private.secure_tokens.sealed_code. Not readable by anon or authenticated. Supabase grants its service role access to Vault, and a migration cannot remove that grant.';
comment on column private.secure_tokens.sealed_code is
  'An offer code bound to its claim, or an invitation link bound to its token until the send result is recorded. Encrypted with the Vault secret offer_code_key.';

revoke all on function private.adoption_daily_email_limit(), private.adoption_email_digest(text),
  private.adoption_email_opted_out(text), private.assert_adoption_email_allowed(uuid, text),
  private.open_adoption_link(uuid), private.has_web_address(text), private.adoption_names_plain(),
  private.adoption_accept_review_reason(private.adoption_activations, uuid, uuid), private.run_adoption_retention(),
  private.s1_adoptable_needs_current_facts(),
  public.stop_adoption_invitation_email(text), public.platform_review_adoption_activation(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.stop_adoption_invitation_email(text) to anon, authenticated;
grant execute on function public.platform_review_adoption_activation(uuid, text, text) to authenticated;

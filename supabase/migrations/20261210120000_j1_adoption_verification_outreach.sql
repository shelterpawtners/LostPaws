-- J1 (#442): outreach sender for Guardian-initiated adoption verification.
--
-- Until now a Guardian request stopped at `submitted` (or `delivery_pending`
-- when a token was issued by hand): nothing emailed the shelter. This packet
-- adds the service-role batch contract that the `adoption-verification-outreach`
-- Edge Function drives. It reuses the Phase 3 records and commands:
--   * private.secure_tokens keeps only SHA-256 digests; raw responder tokens
--     are minted here and returned only to service_role callers;
--   * public.record_adoption_verification_delivery (sent / delivery_failed,
--     first reminder on day 10) and public.record_adoption_verification_reminder
--     (reminder count, next reminder before expiry) stay the state authority;
--   * adoption_verification_by_token / respond_to_adoption_verification are
--     unchanged, so every link minted here opens the same responder screen.
--
-- Window (PRODUCT-REQUIREMENTS § Guardian-initiated adoption verification):
-- the link lasts 30 days from the first send. Reminders go out on days 10, 20
-- and 27 unless the request reaches a terminal status or reminders fail three
-- times in a row. An unresolved request expires on day 30 and the Guardian
-- receives one notice. Each reminder carries a fresh single-use link with the
-- same expiry; earlier links stay valid until the window ends, and the first
-- answer through any of them closes the request.
--
-- Email is the only automated channel. Requests without a shelter email, and
-- demo pets, are never claimed. No clinical data is read or returned.

-------------------------------------------------------------------------------
-- 1. Private outreach ledger (leases, attempts, Guardian expiry notice)
-------------------------------------------------------------------------------
create table private.adoption_verification_outreach (
  request_id uuid primary key references public.adoption_verification_requests(id) on delete cascade,
  lease_token uuid,
  lease_expires_at timestamptz,
  lease_kind text check (lease_kind in ('initial', 'reminder')),
  initial_attempts smallint not null default 0 check (initial_attempts between 0 and 100),
  consecutive_failures smallint not null default 0 check (consecutive_failures between 0 and 100),
  last_attempt_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[a-z0-9_]{1,40}$'),
  retry_after timestamptz,
  guardian_expiry_notice_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((lease_token is null) = (lease_expires_at is null))
);
alter table private.adoption_verification_outreach enable row level security;
revoke all on private.adoption_verification_outreach from public, anon, authenticated;

comment on table private.adoption_verification_outreach is
  'J1: outreach leases and delivery attempts for adoption verification requests. Service functions only; never exposed to clients.';

-------------------------------------------------------------------------------
-- 2. Claim due outreach (initial sends, retries, reminders)
-------------------------------------------------------------------------------
create function public.claim_adoption_verification_outreach(
  p_limit integer default 25,
  p_lease_seconds integer default 300
) returns table(
  request_id uuid,
  lease_token uuid,
  outreach_kind text,
  reminder_number smallint,
  responder_token text,
  token_expires_at timestamptz,
  first_sent_at timestamptz,
  shelter_email text,
  shelter_name text,
  shelter_contact_name text,
  pet_name text,
  approximate_adoption_date date
)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_lease interval := make_interval(secs => least(greatest(coalesce(p_lease_seconds, 300), 60), 3600));
  v_max_initial_attempts constant smallint := 3;
  r record;
  v_kind text;
  v_token text;
  v_digest text;
  v_expires timestamptz;
  v_lease_token uuid;
begin
  for r in
    select q.id, q.status, q.requested_by, q.token_expires_at, q.reminder_count, q.sent_at,
           lower(btrim(q.shelter_email)) as shelter_email, q.shelter_name, q.shelter_contact_name,
           coalesce(nullif(btrim(q.pet_name_at_adoption), ''), p.name) as pet_name,
           q.approximate_adoption_date
    from public.adoption_verification_requests q
    join public.pets p on p.id = q.pet_id
    left join private.adoption_verification_outreach o on o.request_id = q.id
    where nullif(btrim(q.shelter_email), '') is not null
      and not p.is_demo
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
      and (o.retry_after is null or o.retry_after <= now())
      and (
        q.status in ('submitted', 'delivery_pending')
        or (q.status = 'delivery_failed' and coalesce(o.initial_attempts, 0) < v_max_initial_attempts)
        or (q.status in ('sent', 'viewed')
            and q.next_reminder_at <= now()
            and q.reminder_count < 3
            and q.sent_at is not null
            and q.sent_at + interval '10 days' <= now()
            and q.token_expires_at > now())
      )
    order by coalesce(q.next_reminder_at, q.created_at), q.id
    limit v_limit
    for update of q skip locked
  loop
    v_lease_token := gen_random_uuid();
    v_kind := case when r.status in ('sent', 'viewed') then 'reminder' else 'initial' end;

    if v_kind = 'initial' then
      -- A first send (or a retry) gets a fresh 30-day link; any earlier unsent
      -- link for this request stops working.
      v_expires := now() + interval '30 days';
      update private.secure_tokens t
      set revoked_at = coalesce(t.revoked_at, now())
      where t.purpose = 'adoption_verification'
        and t.target_type = 'adoption_verification_request'
        and t.target_id = r.id
        and t.revoked_at is null
        and t.used_at is null;
    else
      v_expires := r.token_expires_at;
    end if;

    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_digest := encode(extensions.digest(v_token, 'sha256'), 'hex');

    insert into private.secure_tokens(purpose, token_digest, target_type, target_id, expires_at, created_by)
    values ('adoption_verification', v_digest, 'adoption_verification_request', r.id, v_expires, r.requested_by);

    if v_kind = 'initial' then
      update public.adoption_verification_requests q
      set token_digest = v_digest,
          token_expires_at = v_expires,
          status = 'delivery_pending',
          next_reminder_at = null,
          updated_at = now()
      where q.id = r.id;
    else
      update public.adoption_verification_requests q
      set token_digest = v_digest, updated_at = now()
      where q.id = r.id;
    end if;

    insert into private.adoption_verification_outreach as o
      (request_id, lease_token, lease_expires_at, lease_kind, initial_attempts, last_attempt_at)
    values (r.id, v_lease_token, now() + v_lease, v_kind, case when v_kind = 'initial' then 1 else 0 end, now())
    on conflict (request_id) do update
    set lease_token = excluded.lease_token,
        lease_expires_at = excluded.lease_expires_at,
        lease_kind = excluded.lease_kind,
        initial_attempts = o.initial_attempts + case when excluded.lease_kind = 'initial' then 1 else 0 end,
        last_attempt_at = excluded.last_attempt_at,
        retry_after = null,
        updated_at = now();

    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (null, 'adoption_verification_outreach_claimed', 'adoption_verification_request', r.id, 'success',
            jsonb_build_object('kind', v_kind, 'expires_at', v_expires));

    request_id := r.id;
    lease_token := v_lease_token;
    outreach_kind := v_kind;
    reminder_number := case when v_kind = 'reminder' then r.reminder_count + 1 else 0 end;
    responder_token := v_token;
    token_expires_at := v_expires;
    first_sent_at := r.sent_at;
    shelter_email := r.shelter_email;
    shelter_name := r.shelter_name;
    shelter_contact_name := r.shelter_contact_name;
    pet_name := r.pet_name;
    approximate_adoption_date := r.approximate_adoption_date;
    return next;
  end loop;
end $$;

comment on function public.claim_adoption_verification_outreach(integer, integer) is
  'J1: service role claims due adoption verification emails under a lease (skip locked) and receives a freshly minted single-use responder token for each.';

-------------------------------------------------------------------------------
-- 3. Complete one claimed send
-------------------------------------------------------------------------------
-- Outcomes: sent | retry_scheduled | delivery_failed | reminder_recorded |
-- reminder_retry | reminders_stopped | state_changed | stale_lease.
create function public.complete_adoption_verification_outreach(
  p_request_id uuid,
  p_lease_token uuid,
  p_delivered boolean,
  p_error_code text default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.adoption_verification_requests;
  v_outreach private.adoption_verification_outreach;
  v_delivered boolean := coalesce(p_delivered, false);
  v_error text := case
    when coalesce(p_delivered, false) then null
    when p_error_code ~ '^[a-z0-9_]{1,40}$' then p_error_code
    else 'transport_failed'
  end;
  v_max_initial_attempts constant smallint := 3;
  v_max_reminder_failures constant smallint := 3;
  v_next timestamptz;
  v_outcome text;
begin
  if p_request_id is null or p_lease_token is null then
    raise exception 'Request and lease are required' using errcode = '22023';
  end if;

  select * into v_request from public.adoption_verification_requests q where q.id = p_request_id for update;
  if v_request.id is null then
    raise exception 'Verification request not found' using errcode = 'P0002';
  end if;
  select * into v_outreach from private.adoption_verification_outreach o where o.request_id = p_request_id for update;
  if v_outreach.request_id is null or v_outreach.lease_token is distinct from p_lease_token then
    return 'stale_lease';
  end if;

  update private.adoption_verification_outreach o
  set lease_token = null, lease_expires_at = null, updated_at = now()
  where o.request_id = p_request_id;

  if v_outreach.lease_kind = 'initial' then
    if v_request.status <> 'delivery_pending' then
      v_outcome := 'state_changed';
    else
      perform public.record_adoption_verification_delivery(p_request_id, v_delivered);
      if v_delivered then
        update private.adoption_verification_outreach o
        set consecutive_failures = 0, last_error_code = null, retry_after = null
        where o.request_id = p_request_id;
        v_outcome := 'sent';
      else
        -- The link never reached anyone: retire it.
        update private.secure_tokens t
        set revoked_at = coalesce(t.revoked_at, now())
        where t.purpose = 'adoption_verification'
          and t.target_type = 'adoption_verification_request'
          and t.target_id = p_request_id
          and t.revoked_at is null
          and t.used_at is null;
        update private.adoption_verification_outreach o
        set consecutive_failures = o.consecutive_failures + 1,
            last_error_code = v_error,
            retry_after = case when o.initial_attempts < v_max_initial_attempts then now() + interval '1 hour' end
        where o.request_id = p_request_id;
        v_outcome := case when v_outreach.initial_attempts < v_max_initial_attempts then 'retry_scheduled' else 'delivery_failed' end;
      end if;
    end if;
  else
    if v_request.status not in ('sent', 'viewed')
       or v_request.reminder_count >= 3
       or v_request.token_expires_at is null
       or v_request.token_expires_at <= now() then
      v_outcome := 'state_changed';
    elsif v_delivered then
      -- Days 10, 20 and 27 from the first send; a late run never bunches reminders.
      v_next := case v_request.reminder_count
        when 0 then v_request.sent_at + interval '20 days'
        when 1 then v_request.sent_at + interval '27 days'
        else null
      end;
      if v_next is not null then
        v_next := greatest(v_next, now() + interval '1 day');
        if v_next >= v_request.token_expires_at then
          v_next := null;
        end if;
      end if;
      perform public.record_adoption_verification_reminder(p_request_id, v_next);
      update private.adoption_verification_outreach o
      set consecutive_failures = 0, last_error_code = null, retry_after = null
      where o.request_id = p_request_id;
      v_outcome := 'reminder_recorded';
    else
      update private.adoption_verification_outreach o
      set consecutive_failures = o.consecutive_failures + 1,
          last_error_code = v_error,
          retry_after = now() + interval '1 hour'
      where o.request_id = p_request_id
      returning * into v_outreach;
      if v_outreach.consecutive_failures >= v_max_reminder_failures then
        update public.adoption_verification_requests q
        set next_reminder_at = null, updated_at = now()
        where q.id = p_request_id;
        v_outcome := 'reminders_stopped';
      else
        v_outcome := 'reminder_retry';
      end if;
    end if;
  end if;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (null, 'adoption_verification_outreach_completed', 'adoption_verification_request', p_request_id,
          case when v_delivered and v_outcome in ('sent', 'reminder_recorded') then 'success' else 'failed' end,
          jsonb_strip_nulls(jsonb_build_object('kind', v_outreach.lease_kind, 'outcome', v_outcome, 'error_code', v_error)));

  return v_outcome;
end $$;

comment on function public.complete_adoption_verification_outreach(uuid, uuid, boolean, text) is
  'J1: service role records the result of one claimed adoption verification email. A lease that is no longer current changes nothing.';

-------------------------------------------------------------------------------
-- 4. Expire unanswered requests and queue one Guardian notice
-------------------------------------------------------------------------------
create function public.expire_adoption_verification_requests(p_limit integer default 100)
returns table(request_id uuid, guardian_email text, shelter_name text, pet_name text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  r record;
begin
  -- Open requests whose window has closed. A request that never reached the
  -- shelter (submitted, delivery_pending, delivery_failed) is not expired here.
  for r in
    select q.id
    from public.adoption_verification_requests q
    where q.status in ('sent', 'viewed', 'more_information_requested')
      and q.token_expires_at <= now()
    order by q.token_expires_at, q.id
    limit v_limit
    for update of q skip locked
  loop
    update public.adoption_verification_requests q
    set status = 'expired', next_reminder_at = null, updated_at = now()
    where q.id = r.id;
    update private.secure_tokens t
    set revoked_at = coalesce(t.revoked_at, now())
    where t.purpose = 'adoption_verification'
      and t.target_type = 'adoption_verification_request'
      and t.target_id = r.id
      and t.revoked_at is null
      and t.used_at is null;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (null, 'adoption_verification_expired', 'adoption_verification_request', r.id, 'success', '{}'::jsonb);
  end loop;

  -- One notice per request this sender delivered, including requests the
  -- responder screen expired lazily. At most once: the notice is a courtesy and
  -- the Passport already shows the expired status.
  for r in
    select q.id, lower(btrim(u.email)) as guardian_email, q.shelter_name, p.name as pet_name
    from public.adoption_verification_requests q
    join private.adoption_verification_outreach o on o.request_id = q.id
    join public.pets p on p.id = q.pet_id
    join auth.users u on u.id = q.requested_by
    where q.status = 'expired'
      and q.sent_at is not null
      and o.guardian_expiry_notice_at is null
      and not p.is_demo
      and nullif(btrim(u.email), '') is not null
    order by q.token_expires_at, q.id
    limit v_limit
    for update of o skip locked
  loop
    update private.adoption_verification_outreach o
    set guardian_expiry_notice_at = now(), updated_at = now()
    where o.request_id = r.id;
    request_id := r.id;
    guardian_email := r.guardian_email;
    shelter_name := r.shelter_name;
    pet_name := r.pet_name;
    return next;
  end loop;
end $$;

comment on function public.expire_adoption_verification_requests(integer) is
  'J1: service role expires unanswered adoption verification requests after the 30-day window and receives each Guardian expiry notice once.';

create function public.record_adoption_verification_expiry_notice(
  p_request_id uuid,
  p_delivered boolean,
  p_error_code text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from private.adoption_verification_outreach o
    where o.request_id = p_request_id and o.guardian_expiry_notice_at is not null
  ) then
    raise exception 'No expiry notice was queued for this request' using errcode = 'P0002';
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (null, 'adoption_verification_expiry_notice', 'adoption_verification_request', p_request_id,
          case when coalesce(p_delivered, false) then 'success' else 'failed' end,
          jsonb_strip_nulls(jsonb_build_object('error_code', case
            when coalesce(p_delivered, false) then null
            when p_error_code ~ '^[a-z0-9_]{1,40}$' then p_error_code
            else 'transport_failed' end)));
end $$;

-------------------------------------------------------------------------------
-- 5. Grants: service role only
-------------------------------------------------------------------------------
revoke all on function public.claim_adoption_verification_outreach(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_adoption_verification_outreach(integer, integer) to service_role;
revoke all on function public.complete_adoption_verification_outreach(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.complete_adoption_verification_outreach(uuid, uuid, boolean, text) to service_role;
revoke all on function public.expire_adoption_verification_requests(integer) from public, anon, authenticated;
grant execute on function public.expire_adoption_verification_requests(integer) to service_role;
revoke all on function public.record_adoption_verification_expiry_notice(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.record_adoption_verification_expiry_notice(uuid, boolean, text) to service_role;

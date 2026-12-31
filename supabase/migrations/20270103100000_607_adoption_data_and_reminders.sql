-- #607: keep adoption data, and reminders over 12 months (owner direction 2026-12-31).
--   1. Time no longer removes anything. Old invitations still expire and their
--      links still stop. Pet details and microchips are kept. A person's contact
--      details are removed only when that person asks.
--   2. Reminders: weekly in the first month, then every 15 days, up to 30 emails
--      in 12 months per address, until the person joins, declines or opts out.
--      They use the settings of 20270102100000 and stay switched off.
-- Forward-only. Undo: a new migration restoring the earlier function bodies.

-------------------------------------------------------------------------------
-- 1. Keep the data
-------------------------------------------------------------------------------
-- Same name and result, so the mailer and any schedule keep working. The last
-- two counts are always 0.
create or replace function private.run_adoption_retention()
returns table(expired_count integer, purged_count integer, contact_cleared_count integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_expired integer := 0;
begin
  for v_id in
    select a.id from private.adoption_activations a
    where a.status = 'invited' and a.expires_at <= now()
    for update skip locked
  loop
    perform private.cl07_expire(v_id);
    v_expired := v_expired + 1;
  end loop;
  return query select v_expired, 0, 0;
end $$;
comment on function public.purge_adoption_activations() is
  'Expires old invitations. Removes no data: contact details go only through platform_remove_adopter_details.';

-- Removing a person's details never touches the pet's microchip.
drop trigger adoption_activations_s1_clear_contact on private.adoption_activations;
drop function private.s1_clear_contact();

comment on table private.adoption_activations is
  'CL-07: adoptions recorded by a shelter or rescue, each inviting its adopter to claim the pet''s PawsPort, already verified. RPCs only. Adopter contact data is visible to the recording shelter''s active members and platform administrators only, and is removed only when the person asks (platform_remove_adopter_details).';
comment on table private.adoption_email_links is
  'Emailed invitation links and the address each went to, as SHA-256 digests, so an old email''s stop link keeps working.';
comment on table private.guardian_leads is
  '#607: one lead per adopter a shelter named. Stage, shelter and dates only; contact details stay on the activation. RPCs only.';

-- Both are for a request that came by email or phone, from someone who may have
-- no account. They act on every adoption recorded for that address.
create function public.platform_stop_adopter_email(p_activation_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_email text;
  v_new boolean;
begin
  select a.adopter_email into v_email from private.adoption_activations a where a.id = p_activation_id;
  if v_email is null then
    raise exception 'There is no email address on this adoption' using errcode = 'P0002';
  end if;
  insert into private.adoption_email_optouts(email_digest) values (private.adoption_email_digest(v_email))
  on conflict do nothing;
  v_new := found;
  if v_new then
    perform private.cl07_audit(v_uid, 'adoption_activation.email_stopped', p_activation_id, 'success',
                               jsonb_build_object('by', 'administrator'));
  end if;
  return v_new;
end $$;

create function public.platform_remove_adopter_details(p_activation_id uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_digest text;
  v_act private.adoption_activations;
  v_count integer := 0;
begin
  select private.adoption_email_digest(a.adopter_email) into v_digest
  from private.adoption_activations a where a.id = p_activation_id and a.adopter_email is not null;
  if v_digest is null then
    raise exception 'There are no contact details on this adoption' using errcode = 'P0002';
  end if;
  -- No more email either, also if a shelter names the same address again.
  insert into private.adoption_email_optouts(email_digest) values (v_digest) on conflict do nothing;
  for v_act in
    select a.* from private.adoption_activations a
    where a.adopter_email is not null and private.adoption_email_digest(a.adopter_email) = v_digest
    order by a.id for update
  loop
    -- An open invitation ends. Any other outcome stays as it was.
    if v_act.status in ('staged', 'invited', 'conflict') then
      perform private.cl07_close_tokens(v_act.id);
    end if;
    update private.adoption_activations a
    set status = case when a.status in ('staged', 'invited', 'conflict') then 'withdrawn' else a.status end,
        withdrawn_at = case when a.status in ('staged', 'invited', 'conflict') then clock_timestamp() else a.withdrawn_at end,
        withdrawn_by = case when a.status in ('staged', 'invited', 'conflict') then v_uid else a.withdrawn_by end,
        withdraw_reason = case when a.status in ('staged', 'invited', 'conflict')
                               then 'The person asked us to remove their details' else a.withdraw_reason end,
        conflict_reason = null, adopter_email = null, adopter_name = null, responder_account_email = null,
        signup_code = null, contact_cleared_at = clock_timestamp()
    where a.id = v_act.id;
    perform private.cl07_audit(v_uid, 'adoption_activation.contact_removed', v_act.id, 'success',
                               jsonb_build_object('from_status', v_act.status));
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-------------------------------------------------------------------------------
-- 2. Reminders over 12 months
-------------------------------------------------------------------------------
create function private.adoption_yearly_email_limit() returns integer
language sql immutable set search_path = '' as $$ select 30 $$;

-- One row per email queued, whoever asked for it. No address is stored.
create table private.adoption_email_log (
  id bigint generated always as identity primary key,
  activation_id uuid not null references private.adoption_activations(id) on delete cascade,
  email_digest text not null check (email_digest ~ '^[0-9a-f]{64}$'),
  delivery_kind text not null,
  reminder_day integer,
  queued_at timestamptz not null default now()
);
create index adoption_email_log_address on private.adoption_email_log(email_digest, queued_at desc);
create index adoption_email_log_activation on private.adoption_email_log(activation_id);
alter table private.adoption_email_log enable row level security;
revoke all on table private.adoption_email_log from public, anon, authenticated;
comment on table private.adoption_email_log is
  'Every adoption email queued, by address digest, for the 12-month limit and so each scheduled reminder goes once.';

-- Null when a shelter asked for the reminder.
alter table private.adoption_activation_deliveries add column reminder_day integer;

create function private.log_adoption_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.adoption_email_log(activation_id, email_digest, delivery_kind, reminder_day)
  select a.id, private.adoption_email_digest(a.adopter_email), new.delivery_kind, new.reminder_day
  from private.adoption_activations a where a.id = new.activation_id and a.adopter_email is not null;
  return null;
end $$;
create trigger adoption_activation_deliveries_log_new after insert on private.adoption_activation_deliveries
  for each row when (new.status = 'pending') execute function private.log_adoption_email();
create trigger adoption_activation_deliveries_log_again after update of status on private.adoption_activation_deliveries
  for each row when (new.status = 'pending' and old.status <> 'pending') execute function private.log_adoption_email();

insert into private.adoption_email_log(activation_id, email_digest, delivery_kind, queued_at)
select a.id, private.adoption_email_digest(a.adopter_email), d.delivery_kind, d.created_at
from private.adoption_activation_deliveries d
join private.adoption_activations a on a.id = d.activation_id
where a.adopter_email is not null;

create function private.adoption_emails_last_year(p_email text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from private.adoption_email_log g
  where g.email_digest = private.adoption_email_digest(p_email) and g.queued_at > now() - interval '12 months'
$$;

-- As 20270101400000, plus the 12-month limit.
create or replace function private.assert_adoption_email_allowed(p_org uuid, p_email text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.adoption_email_opted_out(p_email) then
    raise exception 'This person asked us not to email them. Give them a sign-up code instead'
      using errcode = '23514', hint = 'email_opted_out';
  end if;
  if private.adoption_emails_last_year(p_email) >= private.adoption_yearly_email_limit() then
    raise exception 'This person has had the most emails we send in 12 months. Give them a sign-up code instead'
      using errcode = '23514', hint = 'yearly_email_limit';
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

alter table private.guardian_lead_reminder_settings
  drop constraint guardian_lead_reminder_settings_shelter_alert_day_check,
  add constraint guardian_lead_reminder_settings_shelter_alert_day_check check (shelter_alert_day between 1 and 365),
  alter column reminder_days set default
    '{7,14,21,28,43,58,73,88,103,118,133,148,163,178,193,208,223,238,253,268,283,298,313,328,343,358}';
-- Timing an administrator already chose stays.
update private.guardian_lead_reminder_settings set reminder_days = default where reminder_days = '{3,10,30,60}';

-- As 20270102100000, with up to 29 reminders over 365 days.
create or replace function public.platform_set_guardian_lead_settings(p_reminder_days integer[], p_shelter_alert_day integer, p_enabled boolean default false)
returns table(enabled boolean, reminder_days integer[], shelter_alert_day integer, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_days integer[];
begin
  select array_agg(distinct d order by d) into v_days from unnest(p_reminder_days) d;
  if coalesce(cardinality(v_days), 0) not between 1 and private.adoption_yearly_email_limit() - 1
     or cardinality(v_days) <> cardinality(p_reminder_days)
     or exists (select 1 from unnest(p_reminder_days) d where d is null or d not between 1 and 365) then
    raise exception 'Enter 1 to 29 different days, each from 1 to 365' using errcode = '22023';
  end if;
  if p_shelter_alert_day is null or p_shelter_alert_day not between 1 and 365 then
    raise exception 'Enter a shelter alert day from 1 to 365' using errcode = '22023';
  end if;
  update private.guardian_lead_reminder_settings s
  set enabled = coalesce(p_enabled, false), reminder_days = v_days, shelter_alert_day = p_shelter_alert_day,
      updated_by = v_uid, updated_at = now()
  where s.singleton;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'guardian_lead_settings.update', 'guardian_lead_settings', null, 'success',
          jsonb_build_object('enabled', coalesce(p_enabled, false), 'reminder_days', v_days, 'shelter_alert_day', p_shelter_alert_day));
  return query select s.enabled, s.reminder_days, s.shelter_alert_day, s.updated_at
  from private.guardian_lead_reminder_settings s;
end $$;

-- The one list of reminders due now. Each scheduled day goes once per address,
-- a missed day is not caught up, and emails to one address are 5 days apart.
create function private.adoption_reminders_due()
returns table(activation_id uuid, reminder_day integer)
language sql stable security definer set search_path = '' as $$
  select a.id, r.day
  from private.guardian_lead_reminder_settings s
  join private.guardian_leads l on l.stage in ('new', 'contacted', 'expired')
  join private.adoption_activations a on a.id = l.activation_id
  join public.organizations o on o.id = a.shelter_organization_id and o.status = 'active'
  cross join lateral (select private.crm_today() - (a.invited_at at time zone 'America/Detroit')::date as days) d
  cross join lateral (select max(x) as day from unnest(s.reminder_days) x where x <= d.days) r
  where s.enabled and not a.is_demo and a.invited_at is not null and a.status in ('invited', 'expired')
    and r.day is not null and d.days <= 365
    and a.adopter_email is not null and not private.adoption_email_opted_out(a.adopter_email)
    and private.adoption_emails_last_year(a.adopter_email) < private.adoption_yearly_email_limit()
    and not exists (select 1 from private.adoption_email_log g
                    where g.email_digest = private.adoption_email_digest(a.adopter_email)
                      and (g.queued_at > now() - interval '5 days'
                           or (g.activation_id = a.id and g.reminder_day >= r.day)))
    -- Someone else is named, or the shelter offered the pet again.
    and (a.status = 'invited' or a.shelter_pet_id is null or exists (
      select 1 from private.shelter_pets p
      where p.id = a.shelter_pet_id and p.custody_status = 'in_care'
        and (p.adoptable_at is null or p.adoptable_at <= a.expires_at)
        and not exists (select 1 from private.adoption_activations b
                        where b.shelter_pet_id = p.id and b.id <> a.id
                          and b.status in ('staged', 'invited', 'conflict', 'accepted'))))
$$;

-- Queues what is due. Does nothing while reminders are switched off.
create function private.queue_adoption_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_act private.adoption_activations;
  v_count integer := 0;
begin
  if not exists (select 1 from private.guardian_lead_reminder_settings s where s.enabled) then
    return 0;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('adoption_reminders', 0));
  for v_row in select d.activation_id from private.adoption_reminders_due() d limit 100 loop
    select a.* into v_act from private.adoption_activations a where a.id = v_row.activation_id for update skip locked;
    continue when not found;
    -- Look again: an earlier one in this run may be the same person.
    select d.* into v_row from private.adoption_reminders_due() d where d.activation_id = v_act.id;
    continue when not found;
    if v_act.status = 'expired' then
      update private.adoption_activations a
      set status = 'invited', expires_at = clock_timestamp() + private.cl07_invitation_ttl()
      where a.id = v_act.id;
    end if;
    insert into private.adoption_activation_deliveries as d (activation_id, delivery_kind, reminder_day)
    values (v_act.id, 'reminder', v_row.reminder_day)
    on conflict on constraint adoption_activation_deliveries_once do update
      set status = 'pending', reminder_day = excluded.reminder_day, requested_by = null, attempt_count = 0,
          -- The last email's link stays good until its own date.
          token_id = null, lease_token = null, lease_expires_at = null, last_error_code = null, sent_at = null
      where d.status <> 'pending';
    if found then
      perform private.cl07_audit(null, 'adoption_activation.scheduled_reminder_queued', v_act.id, 'success',
                                 jsonb_build_object('day', v_row.reminder_day));
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

-- As 20270102100000, reading the same list the sender uses.
create or replace function public.platform_guardian_lead_reminder_queue()
returns table(activation_id uuid, shelter_organization_id uuid, days_since_invited integer, reminder_day integer, shelter_alert boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select q.activation_id, q.shelter_organization_id, q.days, q.reminder_day, q.shelter_alert
  from (
    select l.activation_id, l.shelter_organization_id, d.days,
           due.reminder_day,
           d.days >= s.shelter_alert_day as shelter_alert
    from private.guardian_lead_reminder_settings s
    join private.guardian_leads l on l.stage in ('new', 'contacted', 'expired')
    join private.adoption_activations a on a.id = l.activation_id
    cross join lateral (select private.crm_today() - (a.invited_at at time zone 'America/Detroit')::date as days) d
    left join private.adoption_reminders_due() due on due.activation_id = l.activation_id
    where s.enabled and not a.is_demo and a.invited_at is not null
      and a.status in ('invited', 'expired')
      and a.adopter_email is not null and not private.adoption_email_opted_out(a.adopter_email)
  ) q
  where q.reminder_day is not null or q.shelter_alert
  order by q.days desc, q.activation_id;
end $$;

-- As 20270101400000, plus scheduled reminders, and nothing to someone who declined.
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
  perform private.queue_adoption_reminders();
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
  -- Nor does someone who told us no.
  update private.adoption_activation_deliveries d
  set status = 'cancelled', lease_token = null, lease_expires_at = null
  from private.guardian_leads l
  where l.activation_id = d.activation_id and l.stage in ('declined', 'opted_out')
    and d.status = 'pending' and (d.lease_expires_at is null or d.lease_expires_at <= now());

  for v_row in
    select d.id as delivery_id, d.delivery_kind, d.reminder_day, d.attempt_count, d.token_id, a.id as activation_id, a.adopter_email,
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
      -- A scheduled reminder renews the invitation for a full window.
      -- An invitation runs its full window from delivery, also when a sign-up
      -- code started an earlier one.
      v_expires := case when v_row.delivery_kind = 'reminder' and v_row.reminder_day is null then coalesce(v_row.act_expires, clock_timestamp() + private.cl07_invitation_ttl())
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
    if v_d.delivery_kind = 'invitation' or v_d.reminder_day is not null then
      update private.adoption_activations a
      set invited_at = coalesce(a.invited_at, now()),
          reminder_sent_at = case when v_d.delivery_kind = 'reminder' then now() else a.reminder_sent_at end,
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

revoke all on function private.adoption_yearly_email_limit(), private.log_adoption_email(),
  private.adoption_emails_last_year(text), private.adoption_reminders_due(), private.queue_adoption_reminders(),
  public.platform_stop_adopter_email(uuid), public.platform_remove_adopter_details(uuid)
  from public, anon, authenticated;
grant execute on function public.platform_stop_adopter_email(uuid), public.platform_remove_adopter_details(uuid) to authenticated;

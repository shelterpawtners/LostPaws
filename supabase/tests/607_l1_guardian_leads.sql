-- #607 L1: Guardian-from-Shelter leads. Written from the acceptance list.
-- Synthetic data only; everything is rolled back.
-- Limit: one transaction cannot test true concurrency; the state guards are tested instead.
-- Personas: 01 adopter, 02 ordinary member, 03 other shelter, 04 shelter owner, 05 administrator, 06 business.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
set local role postgres;

create function pg_temp.with_paperwork() returns trigger language plpgsql security definer as $$
begin
  new.paperwork_path := 'shelter/' || new.shelter_organization_id || '/' || new.id || '/' || gen_random_uuid() || '.pdf';
  new.paperwork_uploaded_at := clock_timestamp();
  insert into storage.objects(bucket_id, name) values ('adoption-evidence', new.paperwork_path);
  return new;
end $$;
create trigger t_with_paperwork before insert on private.adoption_activations
  for each row execute function pg_temp.with_paperwork();
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, verified_at, is_demo) values
  ('11100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'L1 Humane Society', 'active', now(), false),
  ('11100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'rescue', 'rescue', 'L1 Other Rescue', 'active', now(), false),
  ('11100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'L1 Pet Shop', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('11100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active'),
  ('11100000-0000-4000-8000-000000000002', '10000000-0000-0000-0000-000000000003', 'owner', 'active'),
  ('11100000-0000-4000-8000-000000000003', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
update auth.users set email = 'l1-join@example.invalid' where id = '10000000-0000-0000-0000-000000000001';
update auth.users set email = 'l1-decline@example.invalid' where id = '10000000-0000-0000-0000-000000000002';

create temp table t_act(k text primary key, id uuid);
create temp table t_tok(k text primary key, delivery uuid, lease uuid, token text);
grant all on t_act, t_tok to authenticated, anon, service_role;
create function pg_temp.act(p_k text) returns uuid language sql as $$ select id from t_act where k = p_k $$;
create function pg_temp.tok(p_k text) returns text language sql as $$ select token from t_tok where k = p_k $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
-- Run as authenticated: the shelter owner records and, unless told not to, queues the invitation.
create function pg_temp.invite(p_k text, p_email text, p_send boolean default true) returns void language plpgsql as $$
begin
  perform pg_temp.as_user('04');
  insert into t_act select p_k, r.activation_id from public.record_adoption_activation('11100000-0000-4000-8000-000000000001',
    jsonb_build_object('source_adoption_id', 'L1-' || p_k, 'adopter_email', p_email, 'adopter_name', 'Pat ' || p_k,
      'pet_name', 'Pet ' || p_k, 'species', 'dog', 'adoption_date', to_char(current_date, 'YYYY-MM-DD'),
      'consent_basis', 'adoption_agreement')) r;
  if p_send then perform public.send_adoption_activation(pg_temp.act(p_k)); end if;
end $$;
-- Run as service_role: the mailer claims and delivers everything due.
create function pg_temp.deliver() returns void language plpgsql as $$
begin
  insert into t_tok select a.k, c.delivery_id, c.lease_token, c.invitation_token
  from public.claim_adoption_activation_deliveries(50, 300) c join t_act a on a.id = c.activation_id
  on conflict (k) do update set delivery = excluded.delivery, lease = excluded.lease, token = excluded.token;
  perform public.complete_adoption_activation_delivery(delivery, lease, true) from t_tok;
end $$;
-- Run as postgres: the stored lead.
create function pg_temp.stage(p_k text) returns text language sql security definer as $$
  select stage from private.guardian_leads where activation_id = pg_temp.act(p_k) $$;
create function pg_temp.sent_days_ago(p_k text, p_days int) returns void language sql security definer as $$
  update private.adoption_activations set invited_at = now() - make_interval(days => p_days), expires_at = now() + interval '30 days'
  where id = pg_temp.act(p_k);
  update private.adoption_email_log set queued_at = now() - make_interval(days => p_days) where activation_id = pg_temp.act(p_k) $$;
-- Run as administrator.
create function pg_temp.lead(p_k text) returns jsonb language sql as $$
  select to_jsonb(l) from public.platform_guardian_leads(p_activation_id => pg_temp.act(p_k)) l $$;
create function pg_temp.queued(p_k text) returns boolean language sql as $$
  select exists (select 1 from public.platform_guardian_lead_reminder_queue() q where q.activation_id = pg_temp.act(p_k)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 1. An unanswered invitation is a lead ---------------------------------------------------------------------
set local role authenticated;
select pg_temp.invite('quiet', 'l1-quiet@example.invalid');
select pg_temp.invite('join', 'l1-join@example.invalid');
select pg_temp.invite('decline', 'l1-decline@example.invalid');
select pg_temp.invite('stop', 'l1-stop@example.invalid');
select pg_temp.invite('named', 'l1-named@example.invalid', false);
set local role service_role;
select pg_temp.deliver();
set local role authenticated;
select pg_temp.as_user('05');
select ok(pg_temp.lead('quiet') @> jsonb_build_object('stage', 'new', 'shelter_name', 'L1 Humane Society', 'pet_name', 'Pet quiet',
    'adopter_name', 'Pat quiet', 'adopter_email', 'l1-quiet@example.invalid', 'contact_removed', false),
  'an unanswered invitation shows as a lead with shelter, pet and adopter');
select ok(pg_temp.lead('quiet') ->> 'invited_at' is not null, 'with the invited date');
select is(pg_temp.lead('named') ->> 'stage', 'new', 'an adopter only named is a lead too');
select is((select count(*)::int from public.platform_guardian_leads(p_shelter_organization_id => '11100000-0000-4000-8000-000000000001')), 5,
  'one lead per adopter named');

-- 2. Admin follow-up, notes and the due view ---------------------------------------------------------------
select lives_ok(format($$select public.platform_set_guardian_lead(%L, 'contacted', (now() at time zone 'America/Detroit')::date)$$, pg_temp.act('quiet')), 'admin marks contacted, due today');
select lives_ok(format($$select public.platform_set_guardian_lead(%L, 'new', (now() at time zone 'America/Detroit')::date + 5)$$, pg_temp.act('named')), 'a later follow-up');
select lives_ok(format($$select public.platform_add_guardian_lead_note(%L, 'call', 'Call 555-0100 after six')$$, pg_temp.act('quiet')), 'a note');
select results_eq($$select activation_id from public.platform_guardian_leads(p_due_only => true)$$,
  $$select pg_temp.act('quiet')$$, 'due view shows only follow-ups that are due');
select results_eq($$select activation_id from public.platform_guardian_leads(p_stage => 'contacted')$$,
  $$select pg_temp.act('quiet')$$, 'stage filter');
select is((select count(*)::int from public.platform_guardian_leads(p_shelter_organization_id => '11100000-0000-4000-8000-000000000002')), 0, 'shelter filter');
select throws_ok(format($$select public.platform_set_guardian_lead(%L, 'joined')$$, pg_temp.act('quiet')), '22023', null, 'joined cannot be typed in');
select throws_ok(format($$select public.platform_set_guardian_lead(%L, 'contacted', current_date - 3)$$, pg_temp.act('quiet')), '22023', null, 'no past follow-up');

-- 3. Settings are off by default ---------------------------------------------------------------------------
select ok((select enabled = false and reminder_days[1:6] = '{7,14,21,28,43,58}' and cardinality(reminder_days) = 26
             and shelter_alert_day = 75 from public.platform_guardian_lead_settings()),
  'reminders are off: weekly, then every 15 days; alert 75');
reset role;
select pg_temp.sent_days_ago(k, 11) from t_act where k <> 'named';
set local role authenticated;
select pg_temp.as_user('05');
select is((select count(*)::int from public.platform_guardian_lead_reminder_queue()), 0, 'nothing is queueable while off');
select ok((select enabled = false from public.platform_set_guardian_lead_settings('{3,10,30,60}', 75)), 'saving days leaves them off');
select ok((select enabled from public.platform_set_guardian_lead_settings('{3,10,30,60}', 75, true)), 'switched on for this rolled-back test');
select is((select reminder_day from public.platform_guardian_lead_reminder_queue() where activation_id = pg_temp.act('stop')), 10, 'before opting out, the address is queueable');

-- 4. Accept, decline, opt out ------------------------------------------------------------------------------
select pg_temp.as_user('01');
select is((select result from public.accept_adoption_activation(pg_temp.tok('join'))), 'accepted', 'the adopter accepts');
select pg_temp.as_user('02');
select lives_ok($$select public.decline_adoption_activation(pg_temp.tok('decline'))$$, 'an adopter declines');
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true);
select is(public.stop_adoption_invitation_email(pg_temp.tok('stop')), 'stopped', 'an adopter opts out');
set constraints all immediate;
reset role;
select is(pg_temp.stage('join'), 'joined', 'accepting moves the lead to Joined');
select is(pg_temp.stage('decline'), 'declined', 'declining moves it to Declined');
select is(pg_temp.stage('stop'), 'opted_out', 'opting out moves it to Opted out');
set local role authenticated;
select pg_temp.as_user('05');
select ok(not pg_temp.queued('stop'), 'opted out is never queued');
select ok(not pg_temp.queued('join'), 'joined is not queued');
select ok(not pg_temp.queued('decline'), 'declined is not queued');
select throws_ok(format($$select public.platform_set_guardian_lead(%L, 'contacted', current_date + 2)$$, pg_temp.act('stop')), '55000', null, 'an administrator cannot reopen an opt-out');
select throws_ok(format($$select public.platform_set_guardian_lead(%L, 'new')$$, pg_temp.act('stop')), '55000', null, 'nor reset it');

-- The same address named again, by correction or as a new adoption, stays opted out.
select pg_temp.invite('again', 'L1-Stop@example.invalid', false);
reset role;
select is(pg_temp.stage('again'), 'opted_out', 'a new lead for an opted-out address starts opted out');
set local role authenticated;
select pg_temp.as_user('04');
select public.correct_adoption_adopter(pg_temp.act('named'), 'l1-stop@example.invalid', 'Pat named');
reset role;
select is(pg_temp.stage('named'), 'opted_out', 'so does a lead corrected to that address');
select pg_temp.sent_days_ago('again', 11);
set local role authenticated;
select pg_temp.as_user('05');
select ok(not pg_temp.queued('again') and not pg_temp.queued('named'), 'neither is queueable');

-- The queue checks the opt-out list itself, not only the stored stage.
reset role;
update private.guardian_leads set stage = 'new' where activation_id = pg_temp.act('stop');
set local role authenticated;
select pg_temp.as_user('05');
select ok(not pg_temp.queued('stop'), 'an opted-out address is not queued even with a stale stage');
reset role;
update private.guardian_leads set stage = 'opted_out' where activation_id = pg_temp.act('stop');

-- 5. Who sees what, and direct calls ------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('04');
select is((select count(*)::int from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001')), 6, 'a shelter sees its own invitations');
select ok((select bool_and(not to_jsonb(l) ?| array['body', 'notes', 'next_follow_up_on']) from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001') l), 'without admin notes or follow-up');
select pg_temp.as_user('03');
select throws_ok($$select * from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001')$$, '42501', null, 'not another shelter''s');
select is((select count(*)::int from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000002')), 0, 'its own list is empty');
select pg_temp.as_user('06');
select throws_ok($$select * from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001')$$, '42501', null, 'not a business');
select throws_ok($$select * from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000003')$$, '42501', null, 'not even for its own business');

create temp table t_call(sql text);
grant select on t_call to authenticated, anon;
insert into t_call values
  ('select * from public.platform_guardian_leads()'),
  (format($$select public.platform_set_guardian_lead(%L, 'contacted')$$, pg_temp.act('quiet'))),
  (format($$select public.platform_add_guardian_lead_note(%L, 'note', 'x')$$, pg_temp.act('quiet'))),
  (format('select * from public.platform_guardian_lead_notes(%L)', pg_temp.act('quiet'))),
  ('select * from public.platform_guardian_lead_settings()'),
  ($$select public.platform_set_guardian_lead_settings('{1}', 2, true)$$),
  ('select * from public.platform_guardian_lead_reminder_queue()');
select pg_temp.as_user('02');
select throws_ok(sql, '42501', null, 'user 02 is refused: ' || sql) from t_call;
select pg_temp.as_user('04');
select throws_ok(sql, '42501', null, 'user 04 is refused: ' || sql) from t_call;
select pg_temp.as_user('03');
select throws_ok(sql, '42501', null, 'user 03 is refused: ' || sql) from t_call;
select pg_temp.as_user('06');
select throws_ok(sql, '42501', null, 'user 06 is refused: ' || sql) from t_call;
set local role anon;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', 'anon', true);
select throws_ok(sql, '42501', null, 'anonymous is refused: ' || sql) from t_call;
select throws_ok($$select * from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001')$$, '42501', null, 'anonymous cannot read a shelter list');
reset role;
select ok(not has_table_privilege(r, t, 'select,insert,update,delete'), r || ' has no access to ' || t)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['private.guardian_leads', 'private.guardian_lead_notes', 'private.guardian_lead_reminder_settings']) t;
select is((select count(*)::int from information_schema.columns where table_schema = 'private' and table_name = 'guardian_leads'
           and column_name ~ 'name|email|phone'), 0, 'the lead row has no name, email or phone column');
select throws_ok($$update private.guardian_lead_notes set body = 'rewritten'$$, null, null, 'notes are append-only');

-- 5b. An expired link is still followed up ----------------------------------------
set local role authenticated;
select pg_temp.as_user('05');
select lives_ok(format($$select * from public.platform_set_guardian_lead(%L, 'contacted', (now() at time zone 'America/Detroit')::date)$$, pg_temp.act('quiet')), 'a follow-up is planned while the link is open');
reset role;
update private.adoption_activations set status = 'expired', invited_at = now() - interval '61 days', expires_at = now() - interval '31 days'
where id = pg_temp.act('quiet');
set constraints all immediate;
set local role authenticated;
select pg_temp.as_user('05');
select is(pg_temp.lead('quiet') ->> 'stage', 'expired', 'an expired link shows as Expired');
select ok(pg_temp.lead('quiet') ->> 'next_follow_up_on' is not null, 'the planned follow-up is kept');
select ok(exists (select 1 from public.platform_guardian_leads(p_due_only => true) where activation_id = pg_temp.act('quiet')), 'and it is due for follow-up');
select lives_ok(format($$select * from public.platform_set_guardian_lead(%L, 'expired', null)$$, pg_temp.act('quiet')), 'the follow-up can be changed');
select throws_ok(format($$select * from public.platform_set_guardian_lead(%L, 'contacted', null)$$, pg_temp.act('quiet')), '22023', null, 'an expired lead is not reopened by hand');
select lives_ok($$select * from public.platform_set_guardian_lead_settings(array[3, 10, 30, 60], 75, true)$$, 'reminders are switched on for this check');
select is((select reminder_day from public.platform_guardian_lead_reminder_queue() where activation_id = pg_temp.act('quiet')), 60, 'the day-60 reminder can become due');
select lives_ok($$select * from public.platform_set_guardian_lead_settings(array[3, 10, 30, 60], 75, false)$$, 'and off again');
reset role;

-- 6. Details go only when the person asks -------------------------------------------------------------------
update private.adoption_activations set expires_at = now() - interval '1 day', created_at = now() - interval '2 years'
where id in (pg_temp.act('quiet'), pg_temp.act('stop'));
update private.adoption_activations set created_at = now() - interval '2 years' where id = pg_temp.act('decline');
update private.adoption_activations set accepted_at = now() - interval '2 years' where id = pg_temp.act('join');
set local role authenticated;
select pg_temp.as_user('05');
select lives_ok('select public.purge_adoption_activations()', 'the daily job runs');
set constraints all immediate;
select ok(pg_temp.lead(k) ->> 'adopter_name' is not null and pg_temp.lead(k) ->> 'adopter_email' is not null
    and not (pg_temp.lead(k) ->> 'contact_removed')::boolean, 'age alone keeps the details: ' || k)
from unnest(array['quiet', 'join', 'decline', 'stop']) k;
select is((select count(*)::int from public.platform_guardian_lead_notes(pg_temp.act('quiet'))), 1, 'and the notes');
select is(public.platform_remove_adopter_details(pg_temp.act(k)), n, 'an administrator removes them on request: ' || k)
from (values ('quiet', 1), ('join', 1), ('decline', 1), ('stop', 3)) x(k, n);
set constraints all immediate;
select ok(pg_temp.lead(k) ->> 'adopter_name' is null and pg_temp.lead(k) ->> 'adopter_email' is null
    and (pg_temp.lead(k) ->> 'contact_removed')::boolean, 'name and email are cleared: ' || k)
from unnest(array['quiet', 'join', 'decline', 'stop']) k;
select is(pg_temp.lead('quiet') ->> 'stage', 'opted_out', 'asking for removal also stops email');
select is(pg_temp.lead('join') ->> 'stage', 'joined', 'Joined is kept');
select is(pg_temp.lead('decline') ->> 'stage', 'opted_out', 'for a decline too');
select is(pg_temp.lead('stop') ->> 'stage', 'opted_out', 'Opted out is kept');
select ok(pg_temp.lead('quiet') ->> 'shelter_name' = 'L1 Humane Society' and pg_temp.lead('quiet') ->> 'invited_at' is not null
  and pg_temp.lead('quiet') ->> 'named_at' is not null, 'the shelter and dates remain');
select is((select count(*)::int from public.platform_guardian_lead_notes(pg_temp.act('quiet'))), 0, 'notes leave with the contact details');
select throws_ok(format($$select public.platform_add_guardian_lead_note(%L, 'note', 'jo@example.invalid')$$, pg_temp.act('quiet')), '55000', null, 'and none can be added after');
select ok(not pg_temp.queued('quiet'), 'a cleared lead is not queued');
select pg_temp.as_user('04');
select ok((select bool_and(adopter_name is null and adopter_email is null) from public.shelter_guardian_leads('11100000-0000-4000-8000-000000000001')
  where activation_id in (pg_temp.act('quiet'), pg_temp.act('join'))), 'the shelter view is cleared too');
reset role;
select ok(not exists (select 1 from private.guardian_leads l where to_jsonb(l)::text ~ '@|Pat '), 'no lead row holds contact details');
select ok(not exists (select 1 from private.audit_events where action like 'guardian_lead%' and context::text ~ '555-0100|@'), 'nor does the audit trail');

select * from finish();
rollback;

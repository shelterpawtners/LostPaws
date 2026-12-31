-- #607: adoption data is kept until the person asks, and reminders run over 12
-- months. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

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
  ('ad100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'shelter', 'shelter', 'AD Humane Society', 'active', now(), false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('ad100000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000004', 'owner', 'active');

create temp table t_act(k text primary key, id uuid);
create temp table t_mail(n serial, id uuid, kind text, token text, expires timestamptz);
grant all on t_act, t_mail, t_mail_n_seq to authenticated, anon, service_role;
create function pg_temp.act(p_k text) returns uuid language sql as $$ select id from t_act where k = p_k $$;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p_user, true),
         set_config('request.jwt.claim.role', 'authenticated', true) $$;
create function pg_temp.invite(p_k text, p_email text) returns void language plpgsql as $$
begin
  perform pg_temp.as_user('04');
  insert into t_act select p_k, r.activation_id from public.record_adoption_activation('ad100000-0000-4000-8000-000000000001',
    jsonb_build_object('source_adoption_id', 'AD-' || p_k, 'adopter_email', p_email, 'adopter_name', 'Pat ' || p_k,
      'pet_name', 'Pet ' || p_k, 'species', 'dog', 'adoption_date', to_char(current_date, 'YYYY-MM-DD'),
      'microchip_number', '98511200000' || p_k, 'consent_basis', 'adoption_agreement')) r;
  perform public.send_adoption_activation(pg_temp.act(p_k));
end $$;
-- One mailer run, as the worker does it: expire, claim, record. Returns how many went out.
create function pg_temp.mailer(p_delivered boolean default true) returns integer language plpgsql security definer as $$
declare v integer; r record;
begin
  perform private.run_adoption_retention();
  v := 0;
  for r in select * from public.claim_adoption_activation_deliveries(100, 300) loop
    insert into t_mail(id, kind, token, expires) values (r.activation_id, r.delivery_kind, r.invitation_token, r.token_expires_at);
    perform public.complete_adoption_activation_delivery(r.delivery_id, r.lease_token, p_delivered);
    v := v + 1;
  end loop;
  return v;
end $$;
-- Time passes for one invitation.
create function pg_temp.pass(p_k text, p_days integer) returns void language sql security definer as $$
  update private.adoption_activations set invited_at = invited_at - make_interval(days => p_days),
    expires_at = expires_at - make_interval(days => p_days) where id = pg_temp.act(p_k);
  update private.secure_tokens set expires_at = expires_at - make_interval(days => p_days) where target_id = pg_temp.act(p_k);
  update private.adoption_email_log set queued_at = queued_at - make_interval(days => p_days) where activation_id = pg_temp.act(p_k) $$;
create function pg_temp.sent(p_k text) returns integer language sql security definer as $$
  select count(*)::integer from t_mail where id = pg_temp.act(p_k) $$;
create function pg_temp.status(p_k text) returns text language sql security definer as $$
  select status from private.adoption_activations where id = pg_temp.act(p_k) $$;
create function pg_temp.switch(p_on boolean) returns void language sql security definer as $$
  update private.guardian_lead_reminder_settings set enabled = p_on $$;

-- 1. Off by default ------------------------------------------------------------
select is((select enabled from private.guardian_lead_reminder_settings), false, 'reminders are switched off');
set local role authenticated;
select pg_temp.invite('0001', 'ad-year@example.invalid');
reset role;
select is(pg_temp.mailer(), 1, 'the invitation goes out');
select pg_temp.pass('0001', 7);
select is(pg_temp.mailer(), 0, 'nothing more goes out while off');

-- 2. A year, one mailer run a day ------------------------------------------------
select pg_temp.switch(true);
select is(pg_temp.mailer(), 1, 'day 7: the first reminder');
select is(pg_temp.mailer(), 0, 'once');
create temp table t_days(day integer, n integer);
do $$ begin
  for d in 8..400 loop
    perform pg_temp.pass('0001', 1);
    insert into t_days select d, pg_temp.mailer();
  end loop;
end $$;
select is((select array_agg(day order by day) from t_days where n > 0 and day <= 60), array[14, 21, 28, 43, 58], 'weekly in the first month, then every 15 days');
select ok((select max(day) from t_days where n > 0) = 358 and pg_temp.sent('0001') = 27, 'an invitation and 26 reminders, none after 12 months');
select ok((select bool_and(kind = 'reminder' and expires > now()) from t_mail where n > 1) and (select count(distinct token) = 27 from t_mail),
  'each with its own working link');
select is(pg_temp.status('0001'), 'expired', 'the invitation ends 30 days after the last one');

-- 3. What stops them --------------------------------------------------------------
set local role authenticated;
select pg_temp.invite(k, e) from (values ('0002', 'ad-decline@example.invalid'), ('0003', 'ad-optout@example.invalid'),
  ('0004', 'ad-told-us@example.invalid'), ('0005', 'ad-lapsed@example.invalid'), ('0006', 'ad-withdrawn@example.invalid')) x(k, e);
reset role;
select is(pg_temp.mailer(), 5, 'five invitations');
select pg_temp.pass(k, 8) from unnest(array['0002', '0003', '0004', '0005', '0006']) k;
set local role anon;
select is(public.stop_adoption_invitation_email((select token from t_mail where id = pg_temp.act('0003'))), 'stopped', 'one uses the stop link');
set local role authenticated;
select pg_temp.as_user('05');
select is(public.platform_stop_adopter_email(pg_temp.act('0004')), true, 'one asked by email, and an administrator records it');
select is(public.platform_stop_adopter_email(pg_temp.act('0004')), false, 'recording it again changes nothing');
select lives_ok(format($$select public.platform_set_guardian_lead(%L, 'declined')$$, pg_temp.act('0002')), 'one told us no');
select pg_temp.as_user('04');
select lives_ok(format($$select public.withdraw_adoption_activation(%L, 'Returned')$$, pg_temp.act('0006')), 'the shelter withdrew one');
reset role;
-- The last one's link ran out before reminders reached it.
select pg_temp.switch(false), pg_temp.pass('0005', 30);
select is(pg_temp.mailer(), 0, 'off again');
select is(pg_temp.status('0005'), 'expired', 'its invitation expired');
select pg_temp.switch(true);
select is(pg_temp.mailer(), 1, 'only that one gets a reminder');
select is(pg_temp.sent('0005') || '/' || pg_temp.status('0005'), '2/invited', 'which opens it again');
select ok((select expires_at > now() + interval '29 days' from private.adoption_activations where id = pg_temp.act('0005')), 'for 30 days');

-- A reminder already waiting is not sent to someone who then says no.
select pg_temp.pass('0005', 8);
select is(private.queue_adoption_reminders(), 1, 'a reminder waits');
set local role authenticated;
select pg_temp.as_user('05');
select public.platform_set_guardian_lead(pg_temp.act('0005'), 'declined');
reset role;
select is(pg_temp.mailer(), 0, 'and is cancelled');

-- 4. Thirty in 12 months, whoever asks -----------------------------------------------
set local role authenticated;
select pg_temp.invite('0007', 'ad-cap@example.invalid');
reset role;
select is(pg_temp.mailer(), 1, 'an invitation');
insert into private.adoption_email_log(activation_id, email_digest, delivery_kind, queued_at)
select pg_temp.act('0007'), private.adoption_email_digest('AD-Cap@example.invalid'), 'reminder', now() - interval '20 days' from generate_series(1, 29);
select pg_temp.pass('0007', 8);
select is(pg_temp.mailer(), 0, 'the schedule stops at 30');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok(format('select public.send_adoption_activation(%L)', pg_temp.act('0007')), '23514', null, 'and so does the shelter''s own reminder');
reset role;
update private.adoption_email_log set queued_at = now() - interval '13 months' where activation_id = pg_temp.act('0007') and queued_at < now() - interval '15 days';
select is(pg_temp.mailer(), 1, 'older emails no longer count');
select ok(not exists (select 1 from private.adoption_email_log g where to_jsonb(g)::text like '%@%'), 'the log holds no address');

set local role authenticated;
select pg_temp.as_user('05');
select throws_ok(q, '22023', null, 'refused: ' || q) from (values
  ('select public.platform_set_guardian_lead_settings((select array_agg(g) from generate_series(1, 30) g)::integer[], 75)'),
  ('select public.platform_set_guardian_lead_settings(''{366}'', 75)'),
  ('select public.platform_set_guardian_lead_settings(''{7}'', 366)')) x(q);
select is((select enabled from public.platform_set_guardian_lead_settings((select array_agg(g) from generate_series(1, 29) g)::integer[], 365)), false, '29 reminders fit, and saving switches them off');

-- 5. Kept until the person asks --------------------------------------------------------
reset role;
update private.adoption_activations set created_at = now() - interval '3 years' where id in (select id from t_act);
select results_eq('select purged_count, contact_cleared_count from private.run_adoption_retention()', 'values (0, 0)', 'age removes nothing');
select ok((select bool_and(adopter_email is not null and adopter_name is not null and microchip_number is not null) from private.adoption_activations where id in (select id from t_act)),
  'names, emails and microchips are kept');
select is(pg_temp.status('0002') || '/' || pg_temp.status('0006'), 'invited/withdrawn', 'and outcomes');
set local role authenticated;
select pg_temp.invite('0008', 'AD-Cap@example.invalid');
select throws_ok(format('select public.platform_remove_adopter_details(%L)', pg_temp.act('0007')), '42501', null, 'a shelter cannot remove details');
select throws_ok(format('select public.platform_stop_adopter_email(%L)', pg_temp.act('0007')), '42501', null, 'or record an opt-out');
select pg_temp.as_user('05');
select is(public.platform_remove_adopter_details(pg_temp.act('0007')), 2, 'an administrator removes one person''s details from every adoption');
select throws_ok(format('select public.platform_remove_adopter_details(%L)', pg_temp.act('0007')), 'P0002', null, 'once');
reset role;
select ok((select bool_and(adopter_email is null and adopter_name is null and signup_code is null and status = 'withdrawn' and microchip_number is not null and pet_name is not null)
  from private.adoption_activations where id in (pg_temp.act('0007'), pg_temp.act('0008'))), 'the open invitations end; pet and microchip stay');
select is((select count(*)::integer from private.adoption_activations where adopter_email is null and id in (select id from t_act)), 2, 'nobody else is touched');
set local role authenticated;
select pg_temp.as_user('04');
select throws_ok($$select pg_temp.invite('0009', 'ad-cap@example.invalid')$$, '23514', null, 'and that address gets no new invitation');
set local role anon;
select throws_ok('select public.platform_remove_adopter_details(gen_random_uuid())', '42501', null, 'signed out, neither command runs');

select * from finish();
rollback;

-- #607: table privileges per API role, and support requests. Synthetic data; rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is((select count(*)::int from pg_class c cross join unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m') and has_table_privilege('anon', c.oid, p)),
  0, 'signed-out visitors hold no write privilege on any table');
select is((select count(*)::int from pg_class c cross join unnest(array['TRUNCATE','REFERENCES','TRIGGER']) p
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m') and has_table_privilege('authenticated', c.oid, p)),
  0, 'members hold no truncate, references or trigger privilege');
create table public.zz_new_table(id int);
select ok(not has_table_privilege('anon', 'public.zz_new_table', 'INSERT,UPDATE,DELETE,TRUNCATE'), 'and a new table starts the same way');
select ok(not has_function_privilege('anon', 'public.set_directory_listing_profile(uuid,jsonb)', 'execute')
      and not has_function_privilege('anon', 'public.set_partner_offer_image_path(uuid,text)', 'execute'), 'manager operations need a sign-in');
select is((select allowed_mime_types from storage.buckets where id = 'organization-assets'),
  array['image/jpeg','image/png','image/webp'], 'logos are JPG, PNG or WebP');

create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.ask(p_n integer) returns void language sql as $$
  insert into public.support_tickets(reporter_id, category, subject, description)
  select (select auth.uid()), 'bug', 'FU ' || n, 'Details' from generate_series(1, p_n) n $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.be('03');
select lives_ok($$insert into public.support_tickets(reporter_id, category, subject, description)
  values ('10000000-0000-0000-0000-000000000003', 'bug', 'FU first', 'Details') returning id, reference_code, subject, status$$,
  'a member sends a request and reads back its reference');
select lives_ok($$select id, reference_code, subject, status from public.support_tickets
  where reporter_id = '10000000-0000-0000-0000-000000000003' order by created_at desc$$, 'and lists their requests');
select throws_ok('select resolution_summary from public.support_tickets', '42501', null, 'staff fields are not part of it');
select throws_ok('select author_id from public.support_ticket_messages', '42501', null, 'nor who answered');
select throws_ok($$insert into public.support_tickets(reporter_id, category, subject, description, related_pet_id)
  values ('10000000-0000-0000-0000-000000000003', 'bug', 'FU link', 'Details', gen_random_uuid())$$, '42501', null, 'staff link the records');
select throws_ok($$insert into public.support_tickets(reporter_id, category, subject, description, created_at)
  values ('10000000-0000-0000-0000-000000000003', 'bug', 'FU date', 'Details', now() - interval '9 days')$$, '42501', null, 'the server sets the date');
select throws_ok($$update public.support_tickets set status = 'closed'$$, '42501', null, 'and the status');

select lives_ok('select pg_temp.ask(4)', 'five requests in an hour are fine');
select throws_ok('select pg_temp.ask(1)', '23514', null, 'a sixth is asked to wait');
select pg_temp.be('04');
select lives_ok('select pg_temp.ask(1)', 'another member is not affected');
select pg_temp.be('03');
select lives_ok($$insert into public.support_ticket_messages(ticket_id, author_id, author_kind, visibility, body)
  select s.id, '10000000-0000-0000-0000-000000000003', 'reporter', 'reporter', 'More'
  from (select id from public.support_tickets where subject = 'FU first') s, generate_series(1, 30)$$, 'thirty messages are fine');
select throws_ok($$insert into public.support_ticket_messages(ticket_id, author_id, author_kind, visibility, body)
  select id, '10000000-0000-0000-0000-000000000003', 'reporter', 'reporter', 'More' from public.support_tickets where subject = 'FU first'$$,
  '23514', null, 'one more is asked to wait');

select pg_temp.be('05');
select lives_ok($$select * from public.platform_open_support_case('10000000-0000-0000-0000-000000000003', 'bug', 'p3', 'Opened for them', 'Text here')$$,
  'an administrator can still open a case for that member');
select is((select count(*)::int from public.platform_support_cases(p_member_id => '10000000-0000-0000-0000-000000000003')), 6, 'and sees them all');
select is((select count(*)::int from public.support_tickets where status not in ('resolved', 'closed')
           and reporter_id = '10000000-0000-0000-0000-000000000003'), 6, 'and the waiting count works');

select * from finish();
rollback;

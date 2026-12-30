-- #607 A1 slice 1: founder-only partner tracking. Synthetic data; rolled back.
-- Personas (seed): business owner 10..01, Guardian 10..02, platform admin 10..05.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create temp table t(k text primary key, v uuid);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'America/Detroit')::date $$;

insert into t(k, v) values ('shop', gen_random_uuid()), ('demo', gen_random_uuid());
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
values (pg_temp.id('shop'), '10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'CRM Shop', 'draft', false),
       (pg_temp.id('demo'), '10000000-0000-0000-0000-000000000001', 'pet_business', 'pet_business', 'CRM Demo', 'draft', true);
create temp table before_row as select to_jsonb(o) as j from public.organizations o where o.id = pg_temp.id('shop');

create temp table calls(name text, q text);
grant select on calls to authenticated, anon;
insert into calls values
  ('set', format('select * from public.platform_set_partner_tracking(%L, %L, null)', pg_temp.id('shop'), 'contacted')),
  ('add note', format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('shop'), 'call', 'Hello')),
  ('notes', format('select * from public.platform_partner_notes(%L)', pg_temp.id('shop'))),
  ('tracking', 'select * from public.platform_partner_tracking()'),
  ('history', format('select * from public.platform_partner_history(%L)', pg_temp.id('shop')));

-- Access ----------------------------------------------------------------------
set local role anon;
select throws_ok(q, '42501', null, 'anon is refused: ' || name) from calls;
set local role authenticated;
select pg_temp.be('02');
select throws_ok(q, '42501', null, 'a Guardian is refused: ' || name) from calls;
select pg_temp.be('01');
select throws_ok(q, '42501', null, 'a business owner is refused: ' || name) from calls;
select pg_temp.be('05');
select throws_ok('select * from private.partner_tracking', '42501', null, 'no direct read of tracking, even for an admin');
select throws_ok('select * from private.partner_notes', '42501', null, 'no direct read of notes, even for an admin');
reset role;
select is((select count(*)::int from private.partner_tracking where organization_id = pg_temp.id('shop'))
  + (select count(*)::int from private.partner_notes where organization_id = pg_temp.id('shop')), 0, 'refused calls stored nothing');

-- Stage and follow-up ------------------------------------------------------------
set local role authenticated;
select pg_temp.be('05');
select results_eq(format('select stage, next_follow_up_on, last_contact_on, total_count from public.platform_partner_tracking(array[%L]::uuid[])', pg_temp.id('shop')),
  $$values ('new'::text, null::date, null::date, 1::bigint)$$, 'an untouched organization reads as new');
select results_eq(format('select stage, next_follow_up_on from public.platform_set_partner_tracking(%L, %L, %L)', pg_temp.id('shop'), 'contacted', pg_temp.today() + 7),
  format('values (%L::text, %L::date)', 'contacted', pg_temp.today() + 7), 'an admin sets stage and follow-up');
select lives_ok(format('select * from public.platform_set_partner_tracking(%L, %L, %L)', pg_temp.id('shop'), 'contacted', pg_temp.today() + 7), 'saving the same values is accepted');
select throws_ok(format('select * from public.platform_set_partner_tracking(%L, %L, null)', pg_temp.id('shop'), 'won'), '22023', null, 'an unknown stage is refused');
select throws_ok(format('select * from public.platform_set_partner_tracking(%L, null, null)', pg_temp.id('shop')), '22023', null, 'a missing stage is refused');
select throws_ok(format('select * from public.platform_set_partner_tracking(%L, %L, %L)', pg_temp.id('shop'), 'contacted', pg_temp.today() - 1), '22023', null, 'a new past follow-up is refused');
select throws_ok(format('select * from public.platform_set_partner_tracking(%L, %L, null)', gen_random_uuid(), 'new'), 'P0002', null, 'an unknown organization is refused');
select throws_ok(format('select * from public.platform_set_partner_tracking(%L, %L, null)', pg_temp.id('demo'), 'new'), 'P0002', null, 'a demo organization is refused');
reset role;
select is((select count(*)::int from private.audit_events where action = 'partner_tracking.update' and target_id = pg_temp.id('shop')), 1,
  'one change writes one audit event; saving the same values writes none');
select results_eq(format('select actor_id, context ->> %L, context ->> %L from private.audit_events where action = %L and target_id = %L', 'from', 'to', 'partner_tracking.update', pg_temp.id('shop')),
  $$values ('10000000-0000-0000-0000-000000000005'::uuid, 'new'::text, 'contacted'::text)$$, 'with who and what changed');
update private.partner_tracking set next_follow_up_on = pg_temp.today() - 3 where organization_id = pg_temp.id('shop');
set local role authenticated;
select lives_ok(format('select * from public.platform_set_partner_tracking(%L, %L, %L)', pg_temp.id('shop'), 'at_risk', pg_temp.today() - 3), 'an overdue date may stay while the stage changes');
select is((select next_follow_up_on from public.platform_set_partner_tracking(pg_temp.id('shop'), 'active')), null, 'leaving the date out clears it');

-- Notes ---------------------------------------------------------------------------
select lives_ok(format('select public.platform_add_partner_note(%L, %L, %L, %L)', pg_temp.id('shop'), 'visit', '  Met the owner  ', pg_temp.today() - 2), 'an admin adds a dated visit');
select lives_ok(format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('shop'), 'note', 'Private thought'), 'and a note dated today');
select throws_ok(format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('shop'), 'text', 'x'), '22023', null, 'an unknown kind is refused');
select throws_ok(format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('shop'), 'call', '   '), '22023', null, 'an empty note is refused');
select throws_ok(format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('shop'), 'call', repeat('x', 2001)), '22023', null, 'a very long note is refused');
select throws_ok(format('select public.platform_add_partner_note(%L, %L, %L, %L)', pg_temp.id('shop'), 'call', 'x', pg_temp.today() + 1), '22023', null, 'a future note is refused');
select throws_ok(format('select public.platform_add_partner_note(%L, %L, %L)', pg_temp.id('demo'), 'call', 'x'), 'P0002', null, 'a demo organization takes no notes');
select results_eq(format('select kind, body, occurred_on, total_count from public.platform_partner_notes(%L)', pg_temp.id('shop')),
  format('values (%L::text, %L::text, %L::date, 2::bigint), (%L, %L, %L::date, 2)', 'note', 'Private thought', pg_temp.today(), 'visit', 'Met the owner', pg_temp.today() - 2),
  'notes list newest first');
select results_eq(format('select kind, total_count from public.platform_partner_notes(%L, 1, 1)', pg_temp.id('shop')),
  $$values ('visit'::text, 2::bigint)$$, 'notes are paged');
select results_eq(format('select stage, last_contact_on, last_contact_kind from public.platform_partner_tracking(array[%L]::uuid[])', pg_temp.id('shop')),
  format('values (%L::text, %L::date, %L::text)', 'active', pg_temp.today() - 2, 'visit'), 'last contact is the visit, not the plain note');
select is((select count(*)::int from public.platform_partner_tracking(array[pg_temp.id('demo')])), 0, 'demo organizations are not listed');
reset role;
select throws_ok('update private.partner_notes set body = ''changed''', 'P0001', 'Record is append-only', 'a note cannot be edited');
select throws_ok('delete from private.partner_notes', 'P0001', 'Record is append-only', 'or deleted');
select is((select count(*)::int from private.audit_events where action = 'partner_note.add' and target_id = pg_temp.id('shop')), 2, 'each note is audited');
select is((select count(*)::int from private.audit_events where target_id = pg_temp.id('shop') and context::text ~ 'Met the owner|Private thought'), 0,
  'the note text is not copied into the audit store');

-- History -------------------------------------------------------------------------
insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context, created_at)
values ('10000000-0000-0000-0000-000000000001', 'crm_test.event', 'organization', pg_temp.id('shop'), 'success',
        '{"from":"a","to":{"email":"x@example.invalid"},"user_id":"secret","reason":"Because"}', now() + interval '1 minute'),
       ('10000000-0000-0000-0000-000000000001', 'crm_test.other', 'offer', pg_temp.id('shop'), 'success', '{}', now() + interval '1 minute');
set local role authenticated;
select results_eq(format('select action, details from public.platform_partner_history(%L, 1)', pg_temp.id('shop')),
  $$values ('crm_test.event'::text, '{"from":"a","reason":"Because"}'::jsonb)$$, 'history is newest first and shows approved plain values only');
select is((select count(*)::int from public.platform_partner_history(pg_temp.id('shop')) where action = 'crm_test.other'), 0, 'events on other record types are left out');
select is((select count(*)::int from public.platform_partner_history(pg_temp.id('shop')) where action in ('partner_tracking.update', 'partner_note.add')), 5,
  'stage changes and notes appear in the history');
select is((select h.total_count from public.platform_partner_history(pg_temp.id('shop'), 1, 1) h),
  (select count(*) from public.platform_partner_history(pg_temp.id('shop'))), 'history is paged with a total');

-- Approval and visibility -------------------------------------------------------------
reset role;
select is((select to_jsonb(o) from public.organizations o where o.id = pg_temp.id('shop')), (select j from before_row),
  'the organization record is unchanged, even at stage active');
select is(public.organization_is_public(pg_temp.id('shop')), false, 'and it is still not public');

select * from finish();
rollback;

-- D6 (#403): every offer states its end (an end date or an explicit No expiration).
-- Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2da00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'pet_business', 'pet_business', 'D6 End Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2da00000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000006', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2da00000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000006');
create temp table t_ids(k text primary key, v uuid, o uuid);
grant all on t_ids to authenticated;

create function pg_temp.draft(p_title text, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('title', p_title, 'summary', 'S', 'terms', 'T', 'redemption_instructions', 'Ask',
    'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                   'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_extra
$$;
create function pg_temp.rev(p_k text) returns integer language sql as $$
  select v.draft_revision from public.offer_versions v where v.id = (select t.v from t_ids t where t.k = p_k)
$$;
create function pg_temp.save(p_k text, p_draft jsonb) returns text[] language sql as $$
  select s.issues from public.save_structured_offer_draft((select t.v from t_ids t where t.k = p_k), pg_temp.rev(p_k), p_draft) s
$$;
create function pg_temp.publish(p_k text) returns text language plpgsql as $$
begin
  perform public.acknowledge_structured_offer_terms((select t.v from t_ids t where t.k = p_k), pg_temp.rev(p_k));
  return (select p.version_status from public.publish_structured_offer((select t.v from t_ids t where t.k = p_k), pg_temp.rev(p_k)) p);
end $$;
grant execute on function pg_temp.draft(text, jsonb), pg_temp.rev(text), pg_temp.save(text, jsonb), pg_temp.publish(text) to authenticated;

-- Schema
select col_not_null('public', 'offer_versions', 'open_ended', 'open_ended is required');
select col_default_is('public', 'offer_versions', 'open_ended', 'false', 'a new version has not chosen No expiration');
select is((select count(*)::integer from public.offer_versions v where v.published_at is not null and v.ends_at is null and not v.open_ended),
  0, 'every published version without an end date reads as open-ended (CLAUDE-19)');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', true);
insert into t_ids select 'a', offer_version_id, offer_id
from public.create_structured_offer('2da00000-0000-4000-8000-000000000001', 'pets', pg_temp.draft('No end yet'));

-- A draft without an end choice cannot be published.
select ok((select ('end_choice_missing' = any (p.issues)) from public.preview_structured_offer((select v from t_ids where k = 'a')) p),
  'the preview reports the missing end choice');
select is((select offer->>'open_ended' from public.preview_structured_offer((select v from t_ids where k = 'a'))),
  'false', 'the preview exposes open_ended');
select throws_ok($$select * from public.publish_structured_offer((select v from t_ids where k = 'a'), pg_temp.rev('a'))$$,
  '23514', 'Choose an end date or No expiration before publishing', 'publishing without an end choice is refused');

-- The draft accepts the choice.
select ok(not ('end_choice_missing' = any (pg_temp.save('a', '{"open_ended":true}'))), 'No expiration satisfies the end choice');
select results_eq($$select open_ended, ends_at from public.offer_versions where id = (select v from t_ids where k = 'a')$$,
  $$values (true, null::timestamptz)$$, 'No expiration is recorded');
select throws_ok($$select pg_temp.save('a', '{"open_ended":true,"ends_at":"2099-01-01T00:00:00Z"}')$$,
  '22023', 'Choose an end date or No expiration, not both', 'an end date and No expiration together are refused');
select throws_ok($$select pg_temp.save('a', '{"open_ended":"yes"}')$$,
  '22023', 'No expiration must be true or false', 'open_ended is a boolean');
select ok(not ('end_choice_missing' = any (pg_temp.save('a', '{"ends_at":"2099-01-01T00:00:00Z"}'))), 'an end date satisfies the end choice');
select results_eq($$select open_ended, ends_at from public.offer_versions where id = (select v from t_ids where k = 'a')$$,
  $$values (false, '2099-01-01T00:00:00Z'::timestamptz)$$, 'an end date replaces No expiration');
select pg_temp.save('a', '{"open_ended":true}');
select results_eq($$select open_ended, ends_at from public.offer_versions where id = (select v from t_ids where k = 'a')$$,
  $$values (true, null::timestamptz)$$, 'No expiration clears the end date');
select ok('end_choice_missing' = any (pg_temp.save('a', '{"open_ended":false}')), 'clearing No expiration brings the issue back');
set local role postgres;
select throws_ok($$update public.offer_versions set open_ended = true, ends_at = '2099-01-01' where id = (select v from t_ids where k = 'a')$$,
  '23514', null, 'the table refuses an end date and No expiration together');
set local role authenticated;

-- Published offers state their end in the public list.
select pg_temp.save('a', '{"open_ended":true}');
select is(pg_temp.publish('a'), 'published', 'an open-ended offer publishes');
insert into t_ids select 'b', offer_version_id, offer_id
from public.create_structured_offer('2da00000-0000-4000-8000-000000000001', 'pets',
  pg_temp.draft('Ends later', '{"ends_at":"2099-06-01T00:00:00Z"}'));
select is(pg_temp.publish('b'), 'published', 'a dated offer publishes');
select results_eq($$select title, open_ended, ends_at from public.public_structured_offers('2da00000-0000-4000-8000-000000000001') order by title$$,
  $$values ('Ends later'::text, false, '2099-06-01T00:00:00Z'::timestamptz), ('No end yet'::text, true, null::timestamptz)$$,
  'the public list states each offer''s end');
set local role anon;
select is((select count(*)::integer from public.public_structured_offers('2da00000-0000-4000-8000-000000000001') where open_ended),
  1, 'anonymous visitors see open_ended too');
set local role authenticated;

-- Revisions copy the choice.
insert into t_ids select 'a2', offer_version_id, (select o from t_ids where k = 'a')
from public.start_structured_offer_revision((select o from t_ids where k = 'a'));
select results_eq($$select open_ended, ends_at from public.offer_versions where id = (select v from t_ids where k = 'a2')$$,
  $$values (true, null::timestamptz)$$, 'a revision of an open-ended offer stays open-ended');
select ok((select not ('end_choice_missing' = any (p.issues)) from public.preview_structured_offer((select v from t_ids where k = 'a2')) p),
  'the revision needs no new end choice');
insert into t_ids select 'b2', offer_version_id, (select o from t_ids where k = 'b')
from public.start_structured_offer_revision((select o from t_ids where k = 'b'));
select results_eq($$select open_ended, ends_at from public.offer_versions where id = (select v from t_ids where k = 'b2')$$,
  $$values (false, '2099-06-01T00:00:00Z'::timestamptz)$$, 'a revision of a dated offer keeps its end date');
select is(pg_temp.publish('a2'), 'published', 'the open-ended revision publishes');

-- Published terms stay immutable.
set local role postgres;
select throws_ok($$update public.offer_versions set open_ended = false where id = (select v from t_ids where k = 'a')$$,
  '42501', 'Published terms of a bound offer version are immutable; create a new version',
  'a published version''s end choice cannot change');

select * from finish();
rollback;

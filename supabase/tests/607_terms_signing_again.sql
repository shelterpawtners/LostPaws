-- #607 (D-059 row 19): new business terms, 30 days' notice and a new signature.
-- Synthetic text and data, rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

create temp table t(k text primary key, v uuid, n integer);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.draft(p_k text, p_extra jsonb default '{}') returns void language plpgsql as $$
declare v uuid; o uuid; r integer;
begin
  select offer_id, offer_version_id, draft_revision into o, v, r from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', 'Bath ' || p_k, 'summary', 'Save on a bath', 'terms', 'One per visit', 'open_ended', true, 'standard_price_minor', 5000,
      'redemption_instructions', 'Show the code', 'scope', jsonb_build_object('kind', 'all'),
      'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                     'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_extra);
  insert into t(k, v, n) values (p_k, v, r), (p_k || '-offer', o, 0);
end $$;
create function pg_temp.publish(p_k text) returns text language plpgsql as $$
declare v uuid := pg_temp.id(p_k); r integer; s text;
begin
  select draft_revision into r from public.offer_versions where id = v;
  select a.draft_revision into r from public.acknowledge_structured_offer_terms(v, r) a;
  select p.version_status into s from public.publish_structured_offer(v, r) p;
  return s;
end $$;
set local role authenticated;
select pg_temp.be('01');
do $$
declare d uuid;
begin
  insert into public.organization_onboarding_drafts(created_by, partner_kind, form_data)
  values (auth.uid(), 'petbiz', '{}') returning id into d;
  insert into t(k, v) values ('shop', public.create_partner_organization('petbiz', jsonb_build_object('name', 'Terms Pawtner',
    'email', 'terms607@example.invalid', 'street', '1 Main', 'city', 'Royal Oak', 'state', 'MI', 'postal', '48067'), d));
  perform public.accept_business_terms(pg_temp.id('shop'), 'local-test', true);
  perform public.set_organization_market_side(pg_temp.id('shop'), 'pets', 'activate');
end $$;


create function pg_temp.terms() returns text language sql as $$
  select concat_ws(' ', terms_version, can_accept, accepted_version, signature_due_at is not null) from public.business_terms_status(pg_temp.id('shop')) $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.draft('live');
select is(pg_temp.publish('live'), 'published', 'an offer goes live under the first terms');
select is(pg_temp.terms(), 'local-test f local-test f', 'the first version asks for nothing more');

reset role;
select is((select notice_ends_at from private.business_terms_versions where version = 'local-test'), null, 'and had no notice');
update private.business_terms_versions set status = 'retired' where version = 'local-test';
insert into private.business_terms_versions(version, title, body) values ('test-two', 'Second', E'Test text for local development.\n\nA new line.');
select is((select notice_ends_at from private.business_terms_versions where version = 'test-two'), null, 'a draft has no notice yet');
update private.business_terms_versions set status = 'published', published_at = now(), notice_ends_at = now() + interval '1 day' where version = 'test-two';
select is((select notice_ends_at from private.business_terms_versions where version = 'test-two'), now() + interval '30 days', 'a shorter notice becomes 30 days');
select throws_ok($$update private.business_terms_versions set notice_ends_at = now() where version = 'test-two'$$, '42501', null, 'and cannot be shortened later');

set local role authenticated;
select is(pg_temp.terms(), 'test-two t local-test t', 'an owner is asked to sign the new version');
select is((select accepted_body from public.business_terms_status(pg_temp.id('shop'))), 'Test text for local development. Not real terms.', 'and gets the text they signed, to compare');
select pg_temp.draft('during');
select is(pg_temp.publish('during'), 'published', 'new offers go live during the notice');

-- After the notice. The dates are moved, not the clock.
reset role;
set local session_replication_role = replica;
update private.business_terms_versions set notice_ends_at = now() - interval '1 minute' where version = 'test-two';
update private.organization_terms_acceptances set accepted_at = now() - interval '31 days' where organization_id = pg_temp.id('shop');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.draft('after');
select throws_ok($$select pg_temp.publish('after')$$, '23514', 'An owner of the business has to accept the new business terms before a new offer goes live', 'a new offer needs the new signature');
select is((select count(*)::int from public.public_structured_offers(pg_temp.id('shop'))), 2, 'live offers keep running');
select is((select offer_status from public.set_structured_offer_status(pg_temp.id('live-offer'), 'pause')), 'suspended', 'a live offer can be paused');
select is((select offer_status from public.set_structured_offer_status(pg_temp.id('live-offer'), 'resume')), 'active', 'and resumed');
insert into t(k, v) select 'live2', offer_version_id from public.start_structured_offer_revision(pg_temp.id('live-offer'));
select is(pg_temp.publish('live2'), 'published', 'and changed');
select pg_temp.be('02');
select throws_ok($$select * from public.accept_business_terms(pg_temp.id('shop'), 'test-two', true)$$, '42501', null, 'only an owner signs');
select throws_ok($$select * from public.business_terms_status(pg_temp.id('shop'))$$, '42501', null, 'and only members read it');
select pg_temp.be('01');
select throws_ok($$select * from public.accept_business_terms(pg_temp.id('shop'), 'local-test', true)$$, '23514', null, 'the old version cannot be signed again');
select is((select organization_status from public.accept_business_terms(pg_temp.id('shop'), 'test-two', true)), 'active', 'the owner signs');
select is(pg_temp.publish('after'), 'published', 'and the new offer goes live');
select is(pg_temp.terms(), 'test-two f test-two f', 'nothing more is asked');
reset role;
select is((select count(*)::int from private.organization_terms_acceptances where organization_id = pg_temp.id('shop')), 2, 'both signatures are kept');

select * from finish();
rollback;

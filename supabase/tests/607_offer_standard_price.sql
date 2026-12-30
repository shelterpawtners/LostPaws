-- 607: every new or edited offer states its standard price; offers already
-- live are not touched. Synthetic, rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temp table t(k text primary key, v uuid, n integer);
grant all on t to authenticated, anon;
create function pg_temp.be(p text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || p, true) $$;
create function pg_temp.id(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.draft(p_k text, p_extra jsonb default '{}') returns void language plpgsql as $$
declare v uuid; o uuid; r integer;
begin
  select offer_id, offer_version_id, draft_revision into o, v, r from public.create_structured_offer(pg_temp.id('shop'), 'pets',
    jsonb_build_object('title', 'Bath ' || p_k, 'summary', 'Save on a bath', 'terms', 'One per visit', 'open_ended', true,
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
create function pg_temp.price(p_k text) returns text language sql as
  $$ select standard_price_minor || ' ' || is_example from public.offer_standard_prices(array[pg_temp.id(p_k || '-offer')]) $$;

set local role authenticated;
select pg_temp.be('01');
do $$
declare d uuid;
begin
  insert into public.organization_onboarding_drafts(created_by, partner_kind, form_data)
  values (auth.uid(), 'petbiz', '{}') returning id into d;
  insert into t(k, v) values ('shop', public.create_partner_organization('petbiz', jsonb_build_object('name', 'Price Pawtner',
    'email', 'price607@example.invalid', 'street', '1 Main', 'city', 'Royal Oak', 'state', 'MI', 'postal', '48067'), d));
  perform public.accept_business_terms(pg_temp.id('shop'), 'local-test', true);
  perform public.set_organization_market_side(pg_temp.id('shop'), 'pets', 'activate');
end $$;

select pg_temp.draft('a');
select ok((select 'standard_price_missing' = any (issues) from public.preview_structured_offer(pg_temp.id('a'))), 'a draft without a price says so');
select throws_ok($$select pg_temp.publish('a')$$, '23514', null, 'and cannot be published');
select throws_ok($$select pg_temp.draft('zero', '{"standard_price_minor":0}')$$, '22023', null, 'zero is refused');
select throws_ok($$select pg_temp.draft('frac', '{"standard_price_minor":10.5}')$$, '22023', null, 'fractions of a cent are refused');
select throws_ok($$select pg_temp.draft('text', '{"standard_price_minor":"500"}')$$, '22023', null, 'text is refused');
select throws_ok($$select pg_temp.draft('huge', '{"standard_price_minor":100000001}')$$, '22023', null, 'over $1,000,000 is refused');

select pg_temp.draft('b', '{"standard_price_minor":5000}');
select is(pg_temp.publish('b'), 'published', 'with a price it publishes');
set local role anon;
select is(pg_temp.price('b'), '5000 true', 'anyone sees the price; a whole purchase is an example');
select throws_ok($$select * from public.offer_standard_prices(array(select gen_random_uuid() from generate_series(1, 201)))$$, '22023', null, 'a read has a limit');
reset role;
select throws_ok($$update public.offer_versions set standard_price_minor = 1 where id = pg_temp.id('b')$$, '42501', null, 'a published price is frozen');

set local role authenticated;
insert into t(k, v) select 'b2', offer_version_id from public.start_structured_offer_revision(pg_temp.id('b-offer'));
select is((select standard_price_minor from public.offer_versions where id = pg_temp.id('b2')), 5000::bigint, 'a revision copies the price');
select lives_ok($$select * from public.save_structured_offer_draft(pg_temp.id('b2'), (select draft_revision from public.offer_versions where id = pg_temp.id('b2')), '{"standard_price_minor":6000}')$$, 'it can be changed');
select is(pg_temp.price('b'), '5000 true', 'the live price stays until the change is published');
select is(pg_temp.publish('b2'), 'published', 'the change publishes');
select is(pg_temp.price('b'), '6000 true', 'and shows');

-- An offer published before this rule.
reset role;
alter table public.offer_versions disable trigger offer_versions_m1_bound_terms;
update public.offer_versions set standard_price_minor = null where id = pg_temp.id('b2');
alter table public.offer_versions enable trigger offer_versions_m1_bound_terms;
set local role authenticated;
select is((select count(*)::int from public.public_structured_offers(pg_temp.id('shop'))), 1, 'an older live offer stays live');
select is(pg_temp.price('b'), null, 'and simply shows no price');

select * from finish();
rollback;

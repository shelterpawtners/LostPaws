-- #607 (D-059 rows 14 and 22): the shelter pet reward is at least double, the
-- time existing offers have, and the warning while typing. Synthetic, rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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
create function pg_temp.pair(p_kind text, p_standard int, p_certified int) returns jsonb language sql as $$
  select jsonb_build_object('benefits', case p_kind when 'percent_off'
    then jsonb_build_object('standard', jsonb_build_object('kind', p_kind, 'percent_bps', p_standard),
                            'certified', jsonb_build_object('kind', p_kind, 'percent_bps', p_certified))
    else jsonb_build_object('standard', jsonb_build_object('kind', p_kind, 'amount_minor', p_standard, 'currency_code', 'USD'),
                            'certified', jsonb_build_object('kind', p_kind, 'amount_minor', p_certified, 'currency_code', 'USD')) end)
$$;
create function pg_temp.listed(p_k text) returns boolean language sql as
  $$ select exists (select 1 from public.public_structured_offers() where offer_id = pg_temp.id(p_k || '-offer')) $$;

set local role authenticated;
select pg_temp.be('01');
do $$
declare d uuid;
begin
  insert into public.organization_onboarding_drafts(created_by, partner_kind, form_data)
  values (auth.uid(), 'petbiz', '{}') returning id into d;
  insert into t(k, v) values ('shop', public.create_partner_organization('petbiz', jsonb_build_object('name', 'Double Pawtner',
    'email', 'double607@example.invalid', 'street', '1 Main', 'city', 'Royal Oak', 'state', 'MI', 'postal', '48067'), d));
  perform public.accept_business_terms(pg_temp.id('shop'), 'local-test', true);
  perform public.set_organization_market_side(pg_temp.id('shop'), 'pets', 'activate');
end $$;


-- The rule at publishing
select pg_temp.draft('low', pg_temp.pair('percent_off', 1000, 1999));
select ok((select 'shelter_reward_not_double' = any (issues) from public.preview_structured_offer(pg_temp.id('low'))), 'a smaller shelter pet reward is saved and named');
select throws_ok($$select pg_temp.publish('low')$$, '23514', null, 'and cannot be published');
select pg_temp.draft('low$', pg_temp.pair('amount_off', 501, 1001));
select throws_ok($$select pg_temp.publish('low$')$$, '23514', null, 'dollar rewards follow the rule to the cent');
select pg_temp.draft('even', pg_temp.pair('percent_off', 1000, 2000));
select is(pg_temp.publish('even'), 'published', 'exactly double publishes');
select pg_temp.draft('more', pg_temp.pair('amount_off', 500, 1500));
select is(pg_temp.publish('more'), 'published', 'more than double publishes');
select pg_temp.draft('only', '{"reward_form":"certified_only","benefits":{"standard":null,"certified":{"kind":"percent_off","percent_bps":500}}}');
select is(pg_temp.publish('only'), 'published', 'a shelter-pet-only offer has nothing to compare');

-- An offer that was live before the rule
select is((select count(*)::int from public.offer_reward_rule_notices(pg_temp.id('shop'))), 0, 'no notice while every offer complies');
select pg_temp.draft('old', pg_temp.pair('percent_off', 1000, 2000));
select pg_temp.publish('old');
reset role;
set local session_replication_role = replica;
update public.offer_version_benefits set percent_bps = 1500 where offer_version_id = pg_temp.id('old') and tier = 'certified';
set local session_replication_role = origin;
select ok((select existing_offers_until between now() + interval '20 days' and now() + interval '31 days' from private.offer_rule_dates), 'existing offers have 30 days');
set local role authenticated;
select results_eq($$select offer_id, is_paused from public.offer_reward_rule_notices(pg_temp.id('shop'))$$,
  $$values (pg_temp.id('old-offer'), false)$$, 'the business is told which offer to change');
set local role anon;
select ok(pg_temp.listed('old'), 'it stays listed during the 30 days');
reset role;
update private.offer_rule_dates set existing_offers_until = now() - interval '1 minute';
set local role anon;
select ok(not pg_temp.listed('old'), 'and is not listed after them');
select ok(pg_temp.listed('even'), 'offers that comply are not touched');
reset role;
select ok(not private.if05_offer_open((select o from public.offers o where id = pg_temp.id('old-offer')),
  (select v from public.offer_versions v where id = pg_temp.id('old'))), 'and it gives out no new codes');
set local role authenticated;
select ok((select is_paused from public.offer_reward_rule_notices(pg_temp.id('shop'))), 'the notice says it is paused');
select pg_temp.be('02');
select throws_ok($$select * from public.offer_reward_rule_notices(pg_temp.id('shop'))$$, '42501', null, 'another account cannot read the notice');

-- The warning while typing
set local role authenticated;
select pg_temp.be('01');
select is(public.check_offer_wording(pg_temp.id('shop'), '{"title":"Bath day","summary":"Save on a bath"}'), '{}'::text[], 'ordinary wording has no warning');
select is(cardinality(public.check_offer_wording(pg_temp.id('shop'), '{"title":"Bath day","terms":"Call 248-555-0100"}')), 1, 'a phone number is named');
select ok((public.check_offer_wording(pg_temp.id('shop'), '{"title":"Bath day","terms":"Call 248-555-0100"}'))[1] !~ '^[a-z_]+:', 'without the internal code');
select is(cardinality(public.check_offer_wording(pg_temp.id('shop'), '{"certified_benefit":{"kind":"percent_off","percent_bps":7600}}')), 1, 'a very large reward is named');
select is(cardinality(public.check_offer_wording(pg_temp.id('shop'), '{"title":"Free bath","terms":"With a $40 purchase"}')), 1, 'a hidden condition on free is named');
select throws_ok($$select public.check_offer_wording(pg_temp.id('shop'), '{"certified_benefit":{"percent_bps":"lots"}}')$$, '22023', null, 'a reward that is not a number is refused');
select throws_ok($$select public.check_offer_wording(pg_temp.id('shop'), jsonb_build_object('title', repeat('a', 20001)))$$, '22023', null, 'very long text is refused');
select pg_temp.be('02');
select throws_ok($$select public.check_offer_wording(pg_temp.id('shop'), '{}')$$, '42501', null, 'only the business can check its offers');
set local role anon;
select throws_ok($$select public.check_offer_wording(pg_temp.id('shop'), '{}')$$, '42501', null, 'signed-out visitors cannot');

select * from finish();
rollback;

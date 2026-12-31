begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

select ok(
  exists(
    select 1
    from pg_catalog.pg_class idx
    join pg_catalog.pg_namespace ns on ns.oid=idx.relnamespace
    join pg_catalog.pg_index ix on ix.indexrelid=idx.oid
    where ns.nspname='public'
      and idx.relname='redemptions_one_first_known_per_guardian_partner'
      and ix.indisunique
  ),
  'first-known relationship has a database uniqueness invariant'
);

select ok(
  position(
    'pg_advisory_xact_lock'
    in pg_catalog.pg_get_functiondef('private.record_redemption(uuid,uuid,public.offer_claims,public.offers,text,uuid,jsonb)'::regprocedure)
  ) > 0,
  'relationship classification is serialized across concurrent Guardian + Partner confirmations'
);

create temp table cp5_ids(
  first_offer uuid,
  first_code text,
  first_redemption uuid,
  second_offer uuid,
  second_code text,
  second_redemption uuid,
  adjustment_event bigint
);
insert into cp5_ids default values;
grant select, update on table cp5_ids to authenticated;
-- R3b: offers are structured. Demo offers are never listed or claimable, so a
-- non-demo test business (rolled back) publishes the offer this test claims.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d540000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'CP5 QA Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d540000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d540000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
create function pg_temp.publish_offer(p_org uuid, p_title text, p_extra jsonb default '{}') returns uuid language plpgsql as $f$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer(p_org, 'pets', jsonb_build_object('open_ended', true, 
    'title', p_title, 'summary', 'QA offer', 'terms', 'QA terms', 'redemption_instructions', 'Show the private code.',
    'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                   'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))) || p_extra);
  perform public.acknowledge_structured_offer_terms(v, r);
  perform public.publish_structured_offer(v, r + 1);
  return (select offer_id from public.offer_versions where id = v);
end $f$;
grant execute on function pg_temp.publish_offer(uuid, text, jsonb) to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

update cp5_ids set first_offer=pg_temp.publish_offer('2d540000-0000-4000-8000-000000000001', 'CP5 first-known path');
select is((select o.status::text || '/' || v.status from public.offers o join public.offer_versions v on v.id = o.current_version_id
  where o.id = (select first_offer from cp5_ids)), 'active/published', 'first CP5 offer publishes');

update cp5_ids set second_offer=pg_temp.publish_offer('2d540000-0000-4000-8000-000000000001', 'CP5 returning path');
select is((select o.status::text || '/' || v.status from public.offers o join public.offer_versions v on v.id = o.current_version_id
  where o.id = (select second_offer from cp5_ids)), 'active/published', 'second CP5 offer publishes');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
with c as (select * from public.claim_structured_offer((select first_offer from cp5_ids), '30000000-0000-0000-0000-000000000001'))
update cp5_ids set first_code=c.redeem_code from c;
with c as (select * from public.claim_structured_offer((select second_offer from cp5_ids), '30000000-0000-0000-0000-000000000001'))
update cp5_ids set second_code=c.redeem_code from c;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
-- D5: the business validates a code before confirming it.
select count(*) from cp5_ids, public.validate_redemption_code(cp5_ids.first_code);
update cp5_ids set first_redemption=public.confirm_redemption(
  first_code,
  null,
  '{"retail_amount_minor":"2500","paid_amount_minor":"1800","currency_code":"usd","reference_value_kind":"retail_price","reference_value_source":"receipt","evidence_reference":"qa-receipt-001","evidence_metadata":{"source":"pgTAP"},"partner_customer_attestation":"new_to_business"}'::jsonb
);

select is((select retail_amount_minor from public.redemptions where id=(select first_redemption from cp5_ids)),2500::bigint,'reference amount is stored in integer minor units');
select is((select paid_amount_minor from public.redemptions where id=(select first_redemption from cp5_ids)),1800::bigint,'paid amount is stored in integer minor units');
select is((select candidate_savings_minor from public.redemptions where id=(select first_redemption from cp5_ids)),700::bigint,'candidate savings uses exact non-negative integer math');
select is((select currency_code::text from public.redemptions where id=(select first_redemption from cp5_ids)),'USD','currency is normalized to uppercase');
select is((select reference_value_source from public.redemptions where id=(select first_redemption from cp5_ids)),'receipt','reference provenance is preserved');
select is((select partner_customer_attestation from public.redemptions where id=(select first_redemption from cp5_ids)),'new_to_business','Partner customer attestation is stored separately');
select is((select shelterpawtners_relationship from public.redemptions where id=(select first_redemption from cp5_ids)),'first_known','first non-demo confirmed Partner relationship is first-known');

select count(*) from cp5_ids, public.validate_redemption_code(cp5_ids.second_code);
update cp5_ids set second_redemption=public.confirm_redemption(
  second_code,
  null,
  '{"retail_amount_minor":"1000","paid_amount_minor":"1200","partner_customer_attestation":"existing_customer"}'::jsonb
);
select is((select candidate_savings_minor from public.redemptions where id=(select second_redemption from cp5_ids)),0::bigint,'candidate savings never becomes negative');
select is((select shelterpawtners_relationship from public.redemptions where id=(select second_redemption from cp5_ids)),'returning','later non-demo confirmed redemption is returning');

update cp5_ids set adjustment_event=public.record_redemption_adjustment(
  first_redemption,
  100,
  0,
  'QA correction',
  '{"source":"pgTAP"}'::jsonb
);
select is((select retail_amount_minor from public.redemptions where id=(select first_redemption from cp5_ids)),2500::bigint,'adjustment does not rewrite original captured amount');
select is((select retail_amount_delta_minor from public.redemption_events where id=(select adjustment_event from cp5_ids)),100::bigint,'adjustment is preserved as an append-only delta event');

select lives_ok(format($$select public.reverse_redemption('%s','CP5 reversal QA')$$,(select first_redemption from cp5_ids)),'existing reversal remains append-audited after CP5 extension');

select * from finish();
rollback;

-- GB-2 (issue 583): Shelter donation tiles. Percentage basis is display-only and
-- must match the whole-cent amount; giving-first ids for the badge; a Pawtner's
-- own pledges; reminders due for a later email sender (service role only).
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

set local role postgres;
insert into public.organizations(id,created_by,organization_type,organization_type_code,public_name,status,is_demo) values
 ('2b200000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','pet_business','pet_business','GB2 Main Street Pet Supply','active',false);
insert into public.organization_memberships(organization_id,user_id,role,status) values
 ('2b200000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','owner','active')
on conflict(organization_id,user_id) do update set role=excluded.role,status=excluded.status;
insert into public.organization_partner_profiles(organization_id,publication_status,public_description,business_model,participation_state,published_at)
values('2b200000-0000-0000-0000-000000000001','published','GB2 public profile','online','Basic Partner',now())
on conflict(organization_id) do update set publication_status='published',public_description=excluded.public_description,business_model='online';
insert into public.organization_market_sides(organization_id,market_side,status,activated_by,status_changed_by) values
 ('2b200000-0000-0000-0000-000000000001','pets','active','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003');

create function pg_temp.publish_offer(p_org uuid,p_title text) returns uuid language plpgsql as $f$
declare v uuid; r integer;
begin
  select offer_version_id,draft_revision into v,r from public.create_structured_offer(p_org,'pets',jsonb_build_object('open_ended',true,
    'title',p_title,'summary','GB2 offer','terms','GB2 terms','redemption_instructions','Show the private code.',
    'standard_price_minor', 5000, 'scope',jsonb_build_object('kind','all'),'reward_form','greater_value',
    'benefits',jsonb_build_object('standard',jsonb_build_object('kind','percent_off','percent_bps',1000),
                                  'certified',jsonb_build_object('kind','percent_off','percent_bps',2000))));
  perform public.acknowledge_structured_offer_terms(v,r);
  perform public.publish_structured_offer(v,r+1);
  return (select offer_id from public.offer_versions where id=v);
end $f$;
grant execute on function pg_temp.publish_offer(uuid,text) to authenticated;

create function pg_temp.terms(p_recipient uuid,p_offer uuid,p_amount text,p_pct text,p_typical text,p_ends date) returns jsonb language sql as $f$
  select jsonb_strip_nulls(jsonb_build_object('donation_recipient_id',p_recipient,'offer_id',p_offer,
    'amount_minor',p_amount,'monthly_cap_minor','6000','pledge_percent_bps',p_pct,'typical_sale_minor',p_typical,
    'starts_on',(now() at time zone 'America/Detroit')::date,'ends_on',p_ends))
$f$;
grant execute on function pg_temp.terms(uuid,uuid,text,text,text,date) to authenticated;
create function pg_temp.today() returns date language sql as $f$ select (now() at time zone 'America/Detroit')::date $f$;
grant execute on function pg_temp.today() to authenticated;

create temp table gb(recipient uuid,offer_a uuid,offer_b uuid,offer_c uuid,soon uuid,later uuid);
insert into gb default values;
grant all on gb to authenticated, anon, service_role;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update gb set offer_a=pg_temp.publish_offer('2b200000-0000-0000-0000-000000000001','GB2 reward A'),
              offer_b=pg_temp.publish_offer('2b200000-0000-0000-0000-000000000001','GB2 reward B'),
              offer_c=pg_temp.publish_offer('2b200000-0000-0000-0000-000000000001','GB2 reward C');
set local role postgres;
-- Pledges are off by default (GB-4); this file tests them switched on. The offers
-- above were published first: with pledges on, an offer needs a pledge to go live.
insert into private.giveback_pledge_switch(pledges_open,reason) values(true,'pgTAP');
set local role authenticated;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
update gb set recipient=public.record_giveback_recipient(null,jsonb_build_object(
  'public_name','Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter',
  'ein','38-0000000','eligibility_status','eligible','authorization_reference','GB2-QA-letter',
  'ag_registration_checked_on','2026-12-01','ag_registration_reference','GB2-QA-AG'));
select ok((select recipient is not null from gb),'an authorized recipient is recorded');

-- Percentage basis: both or neither, in range, and equal to the amount to the cent.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'300','500',null,pg_temp.today()+10)),
  'pledge_percent_bps and typical_sale_minor must be given together as whole numbers','a percentage needs its typical sale');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'300','5.5','6000',pg_temp.today()+10)),
  'pledge_percent_bps and typical_sale_minor must be given together as whole numbers','basis points are whole numbers');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'6000','10001','6000',pg_temp.today()+10)),
  'pledge_percent_bps must be between 200 and 10000','more than 100% of the typical sale is rejected');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'119','199','6000',pg_temp.today()+10)),
  'pledge_percent_bps must be between 200 and 10000','less than 2% of the typical sale is rejected');
select lives_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_c from gb),'6000','10000','6000',pg_temp.today()+10)),
  'a 100% full match of a $60 typical sale is accepted (as a draft)');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'100','500','99',pg_temp.today()+10)),
  'typical_sale_minor must be between 100 and 1000000 cents','a typical sale under $1 is rejected');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'301','500','6000',pg_temp.today()+10)),
  'amount_minor must equal the typical sale times the percentage, to the cent, or the smallest pledge when that is more','the amount must match 5% of $60');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',%L::jsonb)$$,
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'300','500','6000',pg_temp.today()+367)),
  'A give-back runs for at most one year','the one-year end-date rule still applies');

update gb set soon=public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',
  pg_temp.terms((select recipient from gb),(select offer_a from gb),'213','500','4250',pg_temp.today()+10));
select is((select amount_minor||' '||pledge_percent_bps||' '||typical_sale_minor||' '||commitment_kind
  from public.partner_contribution_commitments where id=(select soon from gb)),
  '213 500 4250 fixed_per_redemption','5% of $42.50 is saved as 213 cents per reward, half up, with its basis');
update gb set later=public.create_partner_giveback_commitment('2b200000-0000-0000-0000-000000000001',
  pg_temp.terms((select recipient from gb),(select offer_b from gb),'2000',null,null,pg_temp.today()+200));
select is((select pledge_percent_bps is null and typical_sale_minor is null
  from public.partner_contribution_commitments where id=(select later from gb)),true,'a fixed amount without a basis still works (GB-1)');
set local role postgres;
select ok(exists(select 1 from private.audit_events where target_id=(select soon from gb)
  and context->>'pledge_percent_bps'='500' and context->>'typical_sale_minor'='4250'),'the basis is audited');
select throws_ok($$update public.partner_contribution_commitments set amount_minor=999 where id=(select soon from gb)$$,
  '23514',null,'the table itself refuses a basis that no longer matches the amount');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

-- Giving ids: only active pledges on live offers, for anyone.
select is((select count(*) from public.public_giving_back_offer_ids(array[(select offer_a from gb),(select offer_b from gb),(select offer_c from gb)])),
  0::bigint,'draft pledges do not earn the badge');
select is(public.set_partner_contribution_commitment_state((select soon from gb),'active','GB2 QA'),'active','pledge A activates');
select is(public.set_partner_contribution_commitment_state((select later from gb),'active','GB2 QA'),'active','pledge B activates');
set local role anon;
select is((select array_agg(offer_id order by offer_id) from public.public_giving_back_offer_ids(array[(select offer_a from gb),(select offer_b from gb),(select offer_c from gb)])),
  (select array_agg(x order by x) from unnest(array[(select offer_a from gb),(select offer_b from gb)]) x),
  'anonymous visitors see which offers give back, and offer C does not');
set local role authenticated;

-- The Pawtner's own pledges and the in-app reminder window.
select is((select count(*) from public.partner_giveback_pledges('2b200000-0000-0000-0000-000000000001')),2::bigint,'the owner sees both pledges');
select is((select days_left from public.partner_giveback_pledges('2b200000-0000-0000-0000-000000000001') where commitment_id=(select soon from gb)),
  10,'days left counts Detroit calendar days to the last day');
select is((select offer_title||'|'||pledge_percent_bps||'|'||typical_sale_minor||'|'||recipient_name
  from public.partner_giveback_pledges('2b200000-0000-0000-0000-000000000001') where commitment_id=(select soon from gb)),
  'GB2 reward A|500|4250|Royal Oak Civic Foundation','the pledge carries its offer, basis and recipient');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select throws_ok($$select * from public.partner_giveback_pledges('2b200000-0000-0000-0000-000000000001')$$,
  '42501','Not authorized','another business cannot read these pledges');

-- Reminder query for a later email sender: service role only, nothing sent.
select throws_ok($$select * from public.giveback_reminders_due(30)$$,'42501',null,'signed-in users cannot run the reminder query');
set local role anon;
select throws_ok($$select * from public.giveback_reminders_due(30)$$,'42501',null,'anonymous visitors cannot run the reminder query');
set local role service_role;
select is((select array_agg(commitment_id) from public.giveback_reminders_due(30) where partner_organization_id='2b200000-0000-0000-0000-000000000001'),
  array[(select soon from gb)],'only the pledge ending within 30 days is due a reminder');
select is((select contact_user_ids from public.giveback_reminders_due(30) where commitment_id=(select soon from gb)),
  array['10000000-0000-0000-0000-000000000003'::uuid],'the reminder names the owner to contact');
select is((select count(*) from public.giveback_reminders_due(365) where partner_organization_id='2b200000-0000-0000-0000-000000000001'),
  1::bigint,'a window past 90 days is clamped to 90, so the 200-day pledge is not due');

select * from finish();
rollback;

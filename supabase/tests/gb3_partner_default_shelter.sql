-- GB-3 (#695): a Pawtner's default shelter, confirmed per offer, and the shelter
-- link in the public offer give-back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

set local role postgres;
-- Pledges are off by default (GB-4); this file tests them switched on.
insert into private.giveback_pledge_switch(pledges_open,reason) values(true,'pgTAP');
insert into public.organizations(id,created_by,organization_type,organization_type_code,public_name,status,is_demo) values
 ('2b300000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','pet_business','pet_business','GB3 Main Street Pet Supply','active',false),
 ('2b300000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','pet_business','pet_business','GB3 Other Pawtner','active',false),
 ('2b300000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000005','shelter','shelter','GB3 Royal Oak Animal Shelter','active',false);
insert into public.organization_memberships(organization_id,user_id,role,status) values
 ('2b300000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','owner','active'),
 ('2b300000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','owner','active')
on conflict(organization_id,user_id) do update set role=excluded.role,status=excluded.status;

create temp table g3(recipient uuid,pending uuid,listing uuid,offer uuid);
insert into g3 default values;
grant all on g3 to authenticated, anon;

-- An authorized recipient for the shelter, and one still pending.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
update g3 set recipient=public.record_giveback_recipient(null,jsonb_build_object(
  'public_name','GB3 Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter',
  'ein','38-0000003','eligibility_status','eligible','authorization_reference','GB3-QA-letter',
  'organization_id','2b300000-0000-0000-0000-000000000003',
  'ag_registration_checked_on','2026-12-01','ag_registration_reference','GB3-QA-AG'));
update g3 set pending=public.record_giveback_recipient(null,jsonb_build_object(
  'public_name','GB3 Pending Rescue','ein','38-0000004','eligibility_status','eligible',
  'authorization_reference','GB3-QA-letter-2'));

-- The shelter's public listing.
set local role postgres;
update g3 set listing=gen_random_uuid();
insert into public.organization_directory_listings(id,display_name,organization_type_code,listing_status,organization_id,
  source_system_id,provenance_code,created_by)
select (select listing from g3),'GB3 Royal Oak Animal Shelter','shelter','claimed','2b300000-0000-0000-0000-000000000003',
  (select id from public.source_systems order by code limit 1),
  (select code from public.provenance_types order by code limit 1),
  '10000000-0000-0000-0000-000000000005';

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((select count(*) from public.partner_default_recipient('2b300000-0000-0000-0000-000000000001')),0::bigint,
  'a Pawtner starts with no default shelter');
select throws_ok(format($$select public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000001','%s')$$,(select pending from g3)),
  '42501','Recipient has not authorized give-back gifts','an unauthorized recipient cannot be the default');
select is(public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000001',(select recipient from g3)),
  (select recipient from g3),'the owner sets an authorized default shelter');
select is((select public_name||'|'||is_authorized::text||'|'||(listing_id=(select listing from g3))::text
  from public.partner_default_recipient('2b300000-0000-0000-0000-000000000001')),
  'GB3 Royal Oak Civic Foundation|true|true','the default comes back with its public listing');
set local role postgres;
select ok(exists(select 1 from private.audit_events where action='partner_giving_preferences.set_default'
  and target_id='2b300000-0000-0000-0000-000000000001'),'setting the default is audited');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select throws_ok($$insert into public.partner_giving_preferences(organization_id) values('2b300000-0000-0000-0000-000000000001')$$,
  '42501',null,'no direct writes to preferences');

-- Another business cannot read or change it.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select is((select count(*) from public.partner_default_recipient('2b300000-0000-0000-0000-000000000001')),0::bigint,
  'another business cannot read the default');
select is((select count(*) from public.partner_giving_preferences),0::bigint,'another business cannot read the preferences table');
select throws_ok(format($$select public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000001','%s')$$,(select recipient from g3)),
  '42501','Not authorized','another business cannot change the default');

-- A shelter cannot be a giving Pawtner.
set local role postgres;
insert into public.organization_memberships(organization_id,user_id,role,status) values
 ('2b300000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000006','owner','active')
on conflict(organization_id,user_id) do update set role=excluded.role,status=excluded.status;
set local role authenticated;
select throws_ok(format($$select public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000003','%s')$$,(select recipient from g3)),
  'P0001','An active Pawtner organization is required','a shelter has no giving default');

-- Clearing the default.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select ok(public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000001',null) is null,'the owner can clear the default');
select is((select count(*) from public.partner_default_recipient('2b300000-0000-0000-0000-000000000001')),0::bigint,
  'a cleared default is gone');
select is(public.set_partner_default_recipient('2b300000-0000-0000-0000-000000000001',(select recipient from g3)),
  (select recipient from g3),'the default can be set again');

-- The public give-back on an offer names the shelter's listing.
set local role postgres;
insert into public.organization_partner_profiles(organization_id,publication_status,public_description,business_model,participation_state,published_at)
values('2b300000-0000-0000-0000-000000000001','published','GB3 public profile','online','Basic Partner',now())
on conflict(organization_id) do update set publication_status='published',public_description=excluded.public_description,business_model='online';
insert into public.organization_market_sides(organization_id,market_side,status,activated_by,status_changed_by) values
 ('2b300000-0000-0000-0000-000000000001','pets','active','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003')
on conflict do nothing;
create function pg_temp.publish_offer(p_org uuid,p_title text) returns uuid language plpgsql as $f$
declare v uuid; r integer;
begin
  select offer_version_id,draft_revision into v,r from public.create_structured_offer(p_org,'pets',jsonb_build_object('open_ended',true,
    'title',p_title,'summary','GB3 offer','terms','GB3 terms','redemption_instructions','Show the private code.',
    'standard_price_minor', 5000, 'scope',jsonb_build_object('kind','all'),'reward_form','greater_value',
    'benefits',jsonb_build_object('standard',jsonb_build_object('kind','percent_off','percent_bps',1000),
                                  'certified',jsonb_build_object('kind','percent_off','percent_bps',2000))));
  perform public.acknowledge_structured_offer_terms(v,r);
  perform public.publish_structured_offer(v,r+1);
  return (select offer_id from public.offer_versions where id=v);
end $f$;
grant execute on function pg_temp.publish_offer(uuid,text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
-- Published before pledges opened: with them open, an offer needs a pledge to go live.
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open,reason) values(false,'pgTAP: before opening');
set local role authenticated;
update g3 set offer=pg_temp.publish_offer('2b300000-0000-0000-0000-000000000001','GB3 reward');
set local role postgres;
insert into private.giveback_pledge_switch(pledges_open,reason) values(true,'pgTAP: open');
set local role authenticated;
select is(public.set_partner_contribution_commitment_state(public.create_partner_giveback_commitment('2b300000-0000-0000-0000-000000000001',
  jsonb_build_object('donation_recipient_id',(select recipient from g3),'offer_id',(select offer from g3),'amount_minor','100','monthly_cap_minor','10000',
    'starts_on',(now() at time zone 'America/Detroit')::date,'ends_on',(now() at time zone 'America/Detroit')::date+30)),'active','GB3 QA'),
  'active','the offer give-back to the confirmed shelter activates');
set local role anon;
select is((select recipient_name||'|'||(recipient_listing_id=(select listing from g3))::text
  from public.public_offer_giveback((select offer from g3))),
  'GB3 Royal Oak Civic Foundation|true','the public offer links to the shelter that receives the gift');

select * from finish();
rollback;

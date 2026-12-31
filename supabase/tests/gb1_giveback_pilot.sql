-- GB-1 (#581): give-back pilot. Cap, Detroit months, offer scope, recipient
-- authorization, monthly statements, append-only status ladder and RLS.
-- D-055 (full pledge or none) and #607 (every statement due monthly) replaced the
-- partial-pledge and quarter-end rules this file first asserted.
begin;
create extension if not exists pgtap with schema extensions;
select plan(69);

set local role postgres;
insert into public.organizations(id,created_by,organization_type,organization_type_code,public_name,status,is_demo) values
 ('2b100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','pet_business','pet_business','GB1 Main Street Pet Supply','active',false),
 ('2b100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','pet_business','pet_business','GB1 Other Pawtner','active',false);
insert into public.organization_memberships(organization_id,user_id,role,status) values
 ('2b100000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','owner','active'),
 ('2b100000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000006','owner','active')
on conflict(organization_id,user_id) do update set role=excluded.role,status=excluded.status;
insert into public.organization_partner_profiles(organization_id,publication_status,public_description,business_model,participation_state,published_at)
values('2b100000-0000-0000-0000-000000000001','published','GB1 public profile','online','Basic Partner',now())
on conflict(organization_id) do update set publication_status='published',public_description=excluded.public_description,business_model='online';
insert into public.organization_market_sides(organization_id,market_side,status,activated_by,status_changed_by) values
 ('2b100000-0000-0000-0000-000000000001','pets','active','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003');

create function pg_temp.publish_offer(p_org uuid,p_title text) returns uuid language plpgsql as $f$
declare v uuid; r integer;
begin
  select offer_version_id,draft_revision into v,r from public.create_structured_offer(p_org,'pets',jsonb_build_object('open_ended',true,
    'title',p_title,'summary','GB1 offer','terms','GB1 terms','redemption_instructions','Show the private code.',
    'standard_price_minor', 5000, 'scope',jsonb_build_object('kind','all'),'reward_form','greater_value',
    'benefits',jsonb_build_object('standard',jsonb_build_object('kind','percent_off','percent_bps',1000),
                                  'certified',jsonb_build_object('kind','percent_off','percent_bps',2000))));
  perform public.acknowledge_structured_offer_terms(v,r);
  perform public.publish_structured_offer(v,r+1);
  return (select offer_id from public.offer_versions where id=v);
end $f$;
grant execute on function pg_temp.publish_offer(uuid,text) to authenticated;

-- A confirmed redemption at a chosen instant; the accrual trigger runs on insert.
create function pg_temp.redeem(p_offer uuid,p_at timestamptz) returns uuid language plpgsql as $f$
declare rid uuid;
begin
  insert into public.redemptions(offer_id,offer_version_id,guardian_id,partner_organization_id,status,confirmed_at,confirmed_by,paid_amount_minor)
  select o.id,o.current_version_id,'10000000-0000-0000-0000-000000000001',o.organization_id,'confirmed',p_at,'10000000-0000-0000-0000-000000000003',2000
  from public.offers o where o.id=p_offer
  returning id into rid;
  return rid;
end $f$;
create function pg_temp.intent(p_redemption uuid) returns bigint language sql as $f$
  select coalesce(sum(amount_minor),0)::bigint from public.donation_intents where redemption_id=p_redemption and status<>'cancelled'
$f$;

create temp table gb(recipient uuid,commitment uuid,offer_a uuid,offer_b uuid,r1 uuid,payment uuid,wide uuid);
insert into gb default values;
grant all on gb to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update gb set offer_a=pg_temp.publish_offer('2b100000-0000-0000-0000-000000000001','GB1 reward A');
update gb set offer_b=pg_temp.publish_offer('2b100000-0000-0000-0000-000000000001','GB1 reward B');
select ok((select offer_a is not null and offer_b is not null from gb),'two Pawtner offers publish');
set local role postgres;
-- Pledges are off by default (GB-4); this file tests them switched on. The offers
-- above were published first: with pledges on, an offer needs a pledge to go live.
insert into private.giveback_pledge_switch(pledges_open,reason) values(true,'pgTAP');
set local role authenticated;

-- Recipients (4A): only a platform admin records one; it is listed only once fully authorized.
select throws_ok($$select public.record_giveback_recipient(null,'{"public_name":"Royal Oak Civic Foundation"}'::jsonb)$$,
  '42501','Platform administrator required','a Pawtner cannot record a recipient');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
update gb set recipient=public.record_giveback_recipient(null,jsonb_build_object(
  'public_name','Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter',
  'ein','38-0000000','eligibility_status','eligible','authorization_reference','GB1-QA-letter'));
select ok((select recipient is not null from gb),'admin records a recipient');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((select count(*) from public.list_giveback_recipients()),0::bigint,'a recipient without a Michigan AG check is not listed');
select is((select count(*) from public.donation_recipients),0::bigint,'Pawtners cannot read the recipient table directly');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  '{"donation_recipient_id":"%s","amount_minor":"1000","monthly_cap_minor":"2500","starts_on":"2026-01-01","ends_on":"2026-12-31"}'::jsonb)$$,(select recipient from gb)),
  '42501','Recipient has not authorized give-back gifts','an unauthorized recipient cannot be chosen');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select lives_ok(format($$select public.record_giveback_recipient('%s',jsonb_build_object(
  'public_name','Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter',
  'ein','38-0000000','eligibility_status','eligible','authorization_reference','GB1-QA-letter',
  'ag_registration_checked_on','2026-12-01','ag_registration_reference','GB1-QA-AG'))$$,(select recipient from gb)),
  'admin completes the authorization');
set local role postgres;
select ok((select starts_at=now() and ends_at is null from private.giveback_receiving_periods where recipient_id=(select recipient from gb)),'the recipient can receive from the moment it is authorized');
-- The pledges below are dated from January 2026, so it could receive since then.
update private.giveback_receiving_periods set starts_at='2026-01-01 00:00-05' where recipient_id=(select recipient from gb);
select ok(exists(select 1 from private.audit_events where action='giveback_recipient.record' and target_id=(select recipient from gb)),
  'recipient authorization is audited');
set local role authenticated;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((select public_name||' '||designation from public.list_giveback_recipients()),'Royal Oak Civic Foundation for the Royal Oak Animal Shelter',
  'the authorized recipient is listed with its designation');

-- Commitment validation (3A, integer cents).
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  '{"donation_recipient_id":"%s","amount_minor":"10.5","monthly_cap_minor":"2500","starts_on":"2026-01-01","ends_on":"2026-12-31"}'::jsonb)$$,(select recipient from gb)),
  'amount_minor and monthly_cap_minor must be whole cents','fractional cents are rejected');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  '{"donation_recipient_id":"%s","amount_minor":"1000","monthly_cap_minor":"500","starts_on":"2026-01-01","ends_on":"2026-12-31"}'::jsonb)$$,(select recipient from gb)),
  'monthly_cap_minor must be at least the amount and at most 1000000 cents','a cap below the amount is rejected');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  '{"donation_recipient_id":"%s","amount_minor":"1000","monthly_cap_minor":"2500"}'::jsonb)$$,(select recipient from gb)),
  'starts_on and ends_on are required, in order','dates are required for the disclosure');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  '{"donation_recipient_id":"%s","amount_minor":"1000","monthly_cap_minor":"2500","starts_on":"2026-01-01","ends_on":"2026-12-31"}'::jsonb)$$,(select recipient from gb)),
  '42501','Not authorized','another Pawtner cannot pledge for this business');
select throws_ok(format($$select public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000002',
  '{"donation_recipient_id":"%s","offer_id":"%s","amount_minor":"1000","monthly_cap_minor":"2500","starts_on":"2026-01-01","ends_on":"2026-12-31"}'::jsonb)$$,
  (select recipient from gb),(select offer_a from gb)),
  '42501','Offer does not belong to this organization','a give-back cannot target another business''s offer');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update gb set commitment=public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  jsonb_build_object('donation_recipient_id',(select recipient from gb),'offer_id',(select offer_a from gb),
    'amount_minor','1000','monthly_cap_minor','2500','starts_on','2026-01-01','ends_on','2026-12-31'));
select is((select status||' '||amount_minor||' '||monthly_cap_minor from public.partner_contribution_commitments where id=(select commitment from gb)),
  'draft 1000 2500','give-back starts as a draft with exact cents');
select is((select starts_at from public.partner_contribution_commitments where id=(select commitment from gb)),
  '2026-01-01 05:00:00+00'::timestamptz,'start date is midnight in Detroit');
select is(public.set_partner_contribution_commitment_state((select commitment from gb),'active','GB1 QA'),'active','the Pawtner activates it');

-- Accrual with the cap ($10 per reward, at most $25 a month).
set local role postgres;
update gb set r1=pg_temp.redeem(gb.offer_a,'2026-01-05 15:00-05');
select is(pg_temp.intent((select r1 from gb)),1000::bigint,'first January reward pledges $10');
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),'2026-01-06 15:00-05')),1000::bigint,'second January reward pledges $10');
select throws_ok($$select pg_temp.redeem((select offer_a from gb),'2026-01-07 15:00-05')$$,'23514',
  'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.','D-055: with $5 left, a third $10 reward is refused, never part-pledged');
select throws_ok($$select pg_temp.redeem((select offer_a from gb),'2026-01-08 15:00-05')$$,'23514',
  'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.','and stays refused while a full pledge does not fit');
select throws_ok($$select pg_temp.redeem((select offer_a from gb),'2026-01-31 23:30-05')$$,'23514',
  'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.','11:30 pm Jan 31 in Detroit is still January (UTC is February)');
select is(pg_temp.intent(pg_temp.redeem((select offer_b from gb),'2026-02-02 15:00-05')),0::bigint,'a reward on another offer does not accrue');
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),'2026-02-01 00:30-05')),1000::bigint,'the cap resets at midnight Feb 1 in Detroit');
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),'2025-12-31 15:00-05')),0::bigint,'a reward before the start date does not accrue');

update public.redemptions set status='reversed' where id=(select r1 from gb);
select is((select status from public.donation_intents where redemption_id=(select r1 from gb)),'cancelled','a reversed reward cancels its pledge');
select throws_ok($$select pg_temp.redeem((select offer_a from gb),'2026-01-20 15:00-05')$$,'23514',
  'This offer''s shelter pledge budget for the month is used up, so this code cannot be used right now. Do not give the reward. The code works again next month if it has not expired.','a reversal made after January does not reopen Januarys cap');
select is((select sum(di.amount_minor) from public.donation_intents di join public.economic_events e on e.id=di.economic_event_id
  where di.commitment_id=(select commitment from gb)
    and e.effective_at>='2026-01-01 00:00-05' and e.effective_at<'2026-02-01 00:00-05'),2000::numeric,'January holds two full pledges under the $25 cap');
select is((select count(*) from public.donation_intents where commitment_id=(select commitment from gb) and recipient_id=(select recipient from gb)),
  3::bigint,'each pledge records the recipient');

-- Suspended recipient: no new pledges until authorization is restored.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select lives_ok(format($$select public.record_giveback_recipient('%s',jsonb_build_object(
  'public_name','Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter','ein','38-0000000',
  'eligibility_status','suspended','authorization_reference','GB1-QA-letter','ag_registration_checked_on','2026-12-01'))$$,(select recipient from gb)),
  'admin suspends the recipient');
set local role postgres;
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),'2026-03-02 15:00-05')),0::bigint,'a suspended recipient receives no new pledges');
set local role authenticated;
select lives_ok(format($$select public.record_giveback_recipient('%s',jsonb_build_object(
  'public_name','Royal Oak Civic Foundation','designation','for the Royal Oak Animal Shelter','ein','38-0000000',
  'eligibility_status','eligible','authorization_reference','GB1-QA-letter','ag_registration_checked_on','2026-12-01'))$$,(select recipient from gb)),
  'admin restores the recipient');
set local role postgres;
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),'2026-03-03 15:00-05')),1000::bigint,'pledges resume after authorization is restored');

-- Monthly statements (#607): any positive amount is due on the 10th of the next month.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select is((select settlement_status||' '||statement_minor||' '||due_on from public.giveback_settlement_report('2026-01-01')),
  'due 2000 2026-02-10','January is due Feb 10');
select is((select settlement_status||' '||statement_minor||' '||carried_in_minor||' '||due_on from public.giveback_settlement_report('2026-02-01')),
  'due 1000 0 2026-03-10','February $10 is due Mar 10 though small');
select is((select settlement_status||' '||statement_minor||' '||carried_in_minor||' '||accrued_minor||' '||due_on from public.giveback_settlement_report('2026-03-01')),
  'due 1000 0 1000 2026-04-10','March carries nothing in and is due Apr 10');
select is((select settlement_status||' '||statement_minor||' '||carried_in_minor||' '||outstanding_minor from public.giveback_settlement_report('2026-04-01')),
  'nothing_due 0 0 4000','an empty month owes nothing new; unpaid amounts stay outstanding');
select is((select settlement_status||' '||statement_minor from public.giveback_settlement_report(date_trunc('month',now() at time zone 'America/Detroit')::date)),
  'credit_carried_forward -1000','a later reversal is a credit in its own month; January stays closed');
select is((select statement_minor from public.giveback_settlement_report('2026-01-01')),2000::bigint,'the January statement is unchanged by the later reversal');
select is((select recipient_name||' / '||partner_name from public.giveback_settlement_report('2026-01-01')),
  'Royal Oak Civic Foundation / GB1 Main Street Pet Supply','the report names the Pawtner and recipient for the transfer');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select throws_ok($$select * from public.giveback_settlement_report('2026-01-01')$$,'42501','Platform administrator required','the all-Pawtner report is admin-only');
select is((select statement_minor from public.partner_giveback_statement('2b100000-0000-0000-0000-000000000001','2026-01-01')),2000::bigint,
  'a Pawtner sees its own statement');
select throws_ok($$select * from public.partner_giveback_statement('2b100000-0000-0000-0000-000000000002','2026-01-01')$$,'42501','Not authorized',
  'a Pawtner cannot read another business''s statement');

-- Status ladder (5A): pledged is not given.
select is(public.partner_giveback_totals('2b100000-0000-0000-0000-000000000001'),
  '{"currency_code":"USD","pledged_minor":3000,"confirmed_minor":0,"paid_to_giving_partner_minor":0}'::jsonb,'pledges are net of reversals and not counted as given');
-- Review fix 1: Pawtners can no longer forge pledge rows.
select throws_ok(format($$insert into public.donation_intents(partner_organization_id,amount_minor,status,commitment_id)
  values('2b100000-0000-0000-0000-000000000001',99999,'accrued','%s')$$,(select commitment from gb)),
  '42501',null,'a Pawtner cannot insert pledge rows directly');
select throws_ok(format($$select public.record_giveback_payment('2b100000-0000-0000-0000-000000000001',jsonb_build_object(
  'donation_recipient_id','%s','statement_month','2099-01-01','amount_minor','100','paid_on','2026-02-08','evidence_reference','x'))$$,(select recipient from gb)),
  'statement_month cannot be in the future','payments cannot be recorded for future months');
update gb set payment=public.record_giveback_payment('2b100000-0000-0000-0000-000000000001',jsonb_build_object(
  'donation_recipient_id',(select recipient from gb),'statement_month','2026-01-01','amount_minor','2000',
  'paid_on','2026-02-08','evidence_reference','Every.org receipt GB1-QA'));
select is((select event_type from public.partner_giveback_payment_events where payment_id=(select payment from gb)),'paid_to_giving_partner','marking as paid records Paid to Every.org');
select is((select paid_minor||' '||outstanding_minor from public.partner_giveback_statement('2b100000-0000-0000-0000-000000000001','2026-01-01')),'2000 0','the statement shows the payment and nothing outstanding');
select is((select outstanding_minor from public.partner_giveback_statement('2b100000-0000-0000-0000-000000000001','2026-03-01')),2000::bigint,'February and March stay outstanding after the January payment');
select throws_ok(format($$select public.advance_giveback_payment('%s','confirmed_by_recipient','self','x')$$,(select payment from gb)),
  '42501','Platform administrator required','a Pawtner cannot confirm its own gift');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000006',true);
select is((select count(*) from public.partner_giveback_payments),0::bigint,'another Pawtner cannot see the payment');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select throws_ok(format($$select public.advance_giveback_payment('%s','confirmed_by_recipient','too early','ref')$$,(select payment from gb)),
  'Confirmed follows Granted','steps cannot be skipped');
select lives_ok(format($$select public.advance_giveback_payment('%s','granted','Every.org grant seen','grant-ref')$$,(select payment from gb)),'admin records Granted');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((public.partner_giveback_totals('2b100000-0000-0000-0000-000000000001')->>'confirmed_minor'),'0','granted is still not confirmed');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select lives_ok(format($$select public.advance_giveback_payment('%s','confirmed_by_recipient','ROCF confirmed by letter','rocf-ref')$$,(select payment from gb)),'admin records the recipient''s confirmation');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select is((public.partner_giveback_totals('2b100000-0000-0000-0000-000000000001')->>'confirmed_minor'),'2000','only the confirmed amount counts as given');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select throws_ok(format($$select public.advance_giveback_payment('%s','voided','undo','x')$$,(select payment from gb)),
  'A confirmed gift is final','a confirmed gift cannot be voided');
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

set local role postgres;
select throws_ok(format($$update public.partner_giveback_payments set amount_minor=1 where id='%s'$$,(select payment from gb)),
  'Record is append-only','payments are append-only');
select throws_ok(format($$delete from public.partner_giveback_payment_events where payment_id='%s'$$,(select payment from gb)),
  'Record is append-only','ladder events are append-only');

-- Public disclosure facts: only for an active, in-date give-back with an authorized recipient.
update public.partner_contribution_commitments set status='ended' where id=(select commitment from gb);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update gb set wide=public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  jsonb_build_object('donation_recipient_id',(select recipient from gb),'amount_minor','100','monthly_cap_minor','10000',
    'starts_on',(now() at time zone 'America/Detroit')::date,'ends_on',(now() at time zone 'America/Detroit')::date+30));
set local role anon;
select is((select count(*) from public.public_offer_giveback((select offer_a from gb))),0::bigint,'a draft give-back is not disclosed');
set local role authenticated;
select is(public.set_partner_contribution_commitment_state((select wide from gb),'active','GB1 QA'),'active','business-wide give-back activates');
set local role anon;
select is((select partner_name||'|'||amount_minor||'|'||monthly_cap_minor||'|'||recipient_name||'|'||giving_partner_name from public.public_offer_giveback((select offer_b from gb))),
  'GB1 Main Street Pet Supply|100|10000|Royal Oak Civic Foundation|Every.org','anyone can read the disclosure facts for an offer');
select throws_ok($$select * from public.list_giveback_recipients()$$,'42501',null,'anonymous visitors cannot list recipients');

-- Review fix 2: an offer-specific give-back and a business-wide one never stack.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update gb set commitment=public.create_partner_giveback_commitment('2b100000-0000-0000-0000-000000000001',
  jsonb_build_object('donation_recipient_id',(select recipient from gb),'offer_id',(select offer_a from gb),'amount_minor','700','monthly_cap_minor','7000',
    'starts_on',(now() at time zone 'America/Detroit')::date,'ends_on',(now() at time zone 'America/Detroit')::date+30));
select is(public.set_partner_contribution_commitment_state((select commitment from gb),'active','GB1 QA'),'active','offer-specific give-back activates beside the business-wide one');
set local role anon;
select is((select amount_minor from public.public_offer_giveback((select offer_a from gb))),700::bigint,'the offer-specific give-back is the one disclosed');
set local role postgres;
select is(pg_temp.intent(pg_temp.redeem((select offer_a from gb),now())),700::bigint,'a reward accrues only the offer-specific give-back, never both');
select is(pg_temp.intent(pg_temp.redeem((select offer_b from gb),now())),100::bigint,'another offer accrues the business-wide give-back');
update public.offers set status='suspended' where id=(select offer_b from gb);
set local role anon;
select is((select count(*) from public.public_offer_giveback((select offer_b from gb))),0::bigint,'a paused offer discloses nothing');

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);

create temp table media_test(first_id uuid,second_id uuid);
with first_media as (
  insert into public.pet_media(
    pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code
  ) values (
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/first.jpg',
    'First pet photo',0,'guardian_entered'
  ) returning id
)
insert into media_test(first_id) select id from first_media;

with second_media as (
  insert into public.pet_media(
    pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code
  ) values (
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/second.jpg',
    'Second pet photo',10,'guardian_entered'
  ) returning id
)
update media_test set second_id=(select id from second_media);

select is(
  (select count(*) from public.pet_media where pet_id='30000000-0000-0000-0000-000000000001')::bigint,
  2::bigint,
  'Primary Guardian can keep multiple photos for one pet'
);
select lives_ok(
  format('select public.set_primary_pet_media(%L::uuid)',(select second_id from media_test)),
  'Primary Guardian can select a primary image'
);
select is(
  (select id from public.pet_media where pet_id='30000000-0000-0000-0000-000000000001' and is_primary),
  (select second_id from media_test),
  'Exactly the selected image is primary'
);
select lives_ok(
  format(
    'select public.reorder_pet_media(%L::uuid,array[%L::uuid,%L::uuid])',
    '30000000-0000-0000-0000-000000000001',
    (select second_id from media_test),
    (select first_id from media_test)
  ),
  'Primary Guardian can reorder all active pet media atomically'
);
select is(
  (select sort_order from public.pet_media where id=(select second_id from media_test)),
  0,
  'Requested media order is persisted'
);

insert into public.pet_media(
  pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code
) values
  (
    '30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
    'pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/third.jpg',
    'Third pet photo',20,'guardian_entered'
  ),
  (
    '30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
    'pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/fourth.jpg',
    'Fourth pet photo',30,'guardian_entered'
  ),
  (
    '30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',
    'pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/fifth.jpg',
    'Fifth pet photo',40,'guardian_entered'
  );

select is(
  (select count(*) from public.pet_media where pet_id='30000000-0000-0000-0000-000000000001' and media_type='image' and status='active')::bigint,
  5::bigint,
  'Pet Passport allows up to five active photos'
);
select throws_ok(
  $$insert into public.pet_media(pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code) values('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','pet-photos','10000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001/sixth.jpg','Sixth pet photo',50,'guardian_entered')$$,
  '23514',
  'A Pet Passport can have up to 5 active photos.',
  'Database rejects a sixth active Passport photo'
);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select is(
  (select count(*) from public.pet_media where pet_id='30000000-0000-0000-0000-000000000001')::bigint,
  0::bigint,
  'Unrelated Guardian cannot read another pet media gallery'
);
select throws_ok(
  $$insert into public.pet_media(pet_id,created_by,storage_bucket,storage_path) values('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','pet-photos','10000000-0000-0000-0000-000000000002/30000000-0000-0000-0000-000000000001/attack.jpg')$$,
  '42501',null,
  'Unrelated Guardian cannot add media to another pet'
);
select throws_ok(
  format('select public.set_primary_pet_media(%L::uuid)',(select second_id from media_test)),
  '42501',null,
  'Unrelated Guardian cannot change another pet primary image'
);

create temp table feed_test(offer_id uuid,claim_id uuid,code text,redemption_id uuid);
grant select, insert, update on table feed_test to authenticated;
-- R3b: offers are structured. Demo offers are never listed or claimable, so a
-- non-demo test business (rolled back) publishes the offer this test claims.
set local role postgres;
insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo) values
  ('2d520000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'pet_business', 'pet_business', 'Timeline QA Shop', 'active', false);
insert into public.organization_memberships(organization_id, user_id, role, status) values
  ('2d520000-0000-4000-8000-000000000001', '10000000-0000-0000-0000-000000000003', 'owner', 'active');
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('2d520000-0000-4000-8000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');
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
insert into feed_test(offer_id)
select pg_temp.publish_offer('2d520000-0000-4000-8000-000000000001', 'Timeline grooming offer', '{"per_guardian_limit":1}');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
with c as (
  select * from public.claim_structured_offer(
    (select offer_id from feed_test),
    '30000000-0000-0000-0000-000000000001'
  )
)
update feed_test f set claim_id=c.claim_id,code=c.redeem_code from c;

select is(
  (select activity_status from public.guardian_activity_feed(25) where claim_id=(select claim_id from feed_test)),
  'pending',
  'Guardian timeline derives pending status from an unredeemed claim'
);
select is(
  (select offer_title from public.guardian_activity_feed(25) where claim_id=(select claim_id from feed_test)),
  'Timeline grooming offer',
  'Guardian timeline uses the claimed immutable offer-version title'
);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select is(
  (select count(*) from public.guardian_activity_feed(25) where claim_id=(select claim_id from feed_test))::bigint,
  0::bigint,
  'Guardian timeline cannot reveal another Guardian claim'
);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
-- D5: the business validates a code before confirming it.
select count(*) from feed_test, public.validate_redemption_code(feed_test.code);
update feed_test set redemption_id=public.confirm_redemption(code,null);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select is(
  (select activity_status from public.guardian_activity_feed(25) where claim_id=(select claim_id from feed_test)),
  'redeemed',
  'Guardian timeline automatically reflects confirmed redemption state'
);
select ok(
  (select redeemed_at is not null from public.guardian_activity_feed(25) where claim_id=(select claim_id from feed_test)),
  'Redeemed timeline item carries the canonical confirmation timestamp'
);

select * from finish();
rollback;

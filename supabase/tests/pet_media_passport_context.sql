-- Passport media functions ignore Deal Moments, and a Deal Moment's claim owner
-- (not the primary Guardian) controls its removal.
-- Regression guard for the 2026-12-05 drift: the hosted database ran older
-- bodies of set_primary_pet_media, reorder_pet_media and archive_pet_media that
-- lacked the media_context='passport' filters and the Deal Moment branch. Every
-- behavior assertion below fails against those older bodies.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create temp table pm_test(
  pet_id uuid,
  offer_id uuid,
  claim_id uuid,
  moment_id uuid,
  photo_a uuid,
  photo_b uuid
);
grant select, insert, update on table pm_test to authenticated;

-- Seed users: ...0001 is the primary Guardian, ...0002 an active co-Guardian
-- who owns the Deal Moment, ...0003 the partner who publishes the offer.
with p as (
  insert into public.pets(created_by,name,species)
  values('10000000-0000-0000-0000-000000000001','Passport Context QA Pet','dog')
  returning id
)
insert into pm_test(pet_id) select id from p;

insert into public.guardianships(pet_id,guardian_id,relationship,status)
select pet_id,'10000000-0000-0000-0000-000000000001','primary','active' from pm_test;
insert into public.guardianships(pet_id,guardian_id,relationship,status)
select pet_id,'10000000-0000-0000-0000-000000000002','co_guardian','active' from pm_test;

-- Function contract: security definer, empty search_path, authenticated only.
select ok(
  (select bool_and(
      p.prosecdef
      and p.proconfig=array['search_path=""']
      and has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('anon',p.oid,'execute'))
   from pg_proc p
   where p.oid in (
     'public.set_primary_pet_media(uuid)'::regprocedure,
     'public.reorder_pet_media(uuid,uuid[])'::regprocedure,
     'public.archive_pet_media(uuid)'::regprocedure)),
  'Passport media functions stay security definer with an empty search_path, executable by authenticated and not anon'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
update pm_test
set offer_id=public.create_partner_offer(
  '20000000-0000-0000-0000-000000000001',
  '{"title":"Passport context offer","summary":"Passport context QA offer","details":"For local testing only.","terms":"Demo test terms.","category":"Grooming","eligibility_kind":"all_pets","claim_window_days":"30","per_user_limit":"1","redemption_instructions":"Show the private code.","disclosure":"Demo only.","applicability":"online"}'::jsonb
);
select public.set_partner_offer_state((select offer_id from pm_test),'publish');

-- The co-Guardian claims the offer for the shared pet and adds a Deal Moment
-- before any Passport photo exists, so it sorts first among active images.
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
with c as (
  select * from public.claim_offer((select offer_id from pm_test),(select pet_id from pm_test))
)
update pm_test t set claim_id=c.claim_id from c;

with r as (
  select *
  from public.upsert_deal_moment(
    (select claim_id from pm_test),
    '10000000-0000-0000-0000-000000000002/'||(select claim_id::text from pm_test)||'/dddddddd-dddd-4ddd-8ddd-dddddddddddd.webp',
    'Co-Guardian Deal Moment',
    'QA pet at the groomer'
  )
)
update pm_test t set moment_id=r.media_id from r;

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
with a as (
  insert into public.pet_media(pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code)
  select pet_id,'10000000-0000-0000-0000-000000000001','pet-photos',
    '10000000-0000-0000-0000-000000000001/'||pet_id::text||'/passport-a.jpg','Passport A',10,'guardian_entered'
  from pm_test
  returning id
)
update pm_test t set photo_a=a.id from a;
with b as (
  insert into public.pet_media(pet_id,created_by,storage_bucket,storage_path,caption,sort_order,provenance_code)
  select pet_id,'10000000-0000-0000-0000-000000000001','pet-photos',
    '10000000-0000-0000-0000-000000000001/'||pet_id::text||'/passport-b.jpg','Passport B',20,'guardian_entered'
  from pm_test
  returning id
)
update pm_test t set photo_b=b.id from b;

-- Reorder: the order covers Passport media only.
select lives_ok(
  format('select public.reorder_pet_media(%L::uuid,array[%L,%L]::uuid[])',
    (select pet_id from pm_test),(select photo_b from pm_test),(select photo_a from pm_test)),
  'Primary Guardian can reorder Passport photos without listing the Deal Moment'
);
select throws_ok(
  format('select public.reorder_pet_media(%L::uuid,array[%L,%L,%L]::uuid[])',
    (select pet_id from pm_test),(select photo_b from pm_test),(select photo_a from pm_test),(select moment_id from pm_test)),
  '22023',
  'Media order must contain every active Passport media item exactly once',
  'A Passport reorder cannot include Deal Moment media'
);

-- Set primary: a Deal Moment can never become the primary Passport image.
select throws_ok(
  format('select public.set_primary_pet_media(%L::uuid)',(select moment_id from pm_test)),
  '22023',
  'Active Passport image not found',
  'Primary Guardian cannot make a Deal Moment the primary Passport image'
);
select lives_ok(
  format('select public.set_primary_pet_media(%L::uuid)',(select photo_a from pm_test)),
  'Primary Guardian can set a Passport photo as primary'
);

-- Archive: Deal Moments belong to their claim owner, not the primary Guardian.
select throws_ok(
  format('select * from public.archive_pet_media(%L::uuid)',(select moment_id from pm_test)),
  '42501',
  'Deal Moment owner authority required',
  'Primary Guardian cannot archive a co-Guardian''s Deal Moment'
);

-- Archiving the primary photo promotes the next Passport photo, never the
-- Deal Moment, even though the Deal Moment sorts first.
select lives_ok(
  format('select * from public.archive_pet_media(%L::uuid)',(select photo_a from pm_test)),
  'Primary Guardian can archive the primary Passport photo'
);
select lives_ok(
  format('select * from public.archive_pet_media(%L::uuid)',(select photo_b from pm_test)),
  'Primary Guardian can archive the last Passport photo while a Deal Moment stays active'
);

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',true);
select lives_ok(
  format('select * from public.archive_pet_media(%L::uuid)',(select moment_id from pm_test)),
  'Deal Moment owner who is not the primary Guardian can archive their Deal Moment'
);

-- Outcomes are read as the test owner so RLS does not hide claim-owned rows.
reset role;
select is(
  (select array_agg(sort_order order by sort_order) from public.pet_media
   where id in ((select photo_a from pm_test),(select photo_b from pm_test))),
  array[0,10],
  'Reorder wrote Passport positions from the supplied order'
);
select is(
  (select sort_order from public.pet_media where id=(select photo_b from pm_test)),
  0,
  'Passport B moved to the first position'
);
select is(
  (select sort_order from public.pet_media where id=(select moment_id from pm_test)),
  0,
  'Reorder left the Deal Moment position unchanged'
);
select is(
  (select count(*) from public.pet_media where pet_id=(select pet_id from pm_test) and is_primary)::bigint,
  0::bigint,
  'No media is primary after the Passport photos are archived, and the Deal Moment never was'
);
select is(
  (select primary_photo_path from public.pets where id=(select pet_id from pm_test)),
  null::text,
  'The legacy primary photo pointer is cleared rather than pointing at a Deal Moment'
);
select is(
  (select status from public.pet_media where id=(select moment_id from pm_test)),
  'archived',
  'The Deal Moment was archived by its owner'
);
select is(
  (select count(*) from public.pet_media where pet_id=(select pet_id from pm_test) and status='active')::bigint,
  0::bigint,
  'No active media remains for the pet'
);

select * from finish();
rollback;

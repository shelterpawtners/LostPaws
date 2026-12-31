begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

-- Issue #155 offer links, on the structured offer path. R3b removed the legacy
-- commands, and with them the checks for fields only they wrote (the
-- source_url fallback, product_label, cta_label and image_urls). The product
-- link (destination_url) and the image URL check constraint remain.
-- Org A (20000000-...0001, owned by user 10000000-...0003) is a seeded demo
-- org; the public list excludes demo orgs, so flip that flag for this
-- rolled-back transaction only, same as issue_154's own test.
update public.organizations set is_demo=false where id='20000000-0000-0000-0000-000000000001';
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')
on conflict (organization_id, market_side) do nothing;
create temp table t155(k text primary key, offer_id uuid, version_id uuid, rev integer);
grant all on t155 to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

-- A non-https destination_url is rejected.
select throws_ok(
  $$select * from public.create_structured_offer('20000000-0000-0000-0000-000000000001', 'pets', jsonb_build_object('title','Bad URL Offer','destination_url','http://insecure.example.com'))$$,
  '22023', null,
  'a non-https destination_url is rejected'
);

-- A fully-populated Etsy-style offer.
insert into t155 select 'etsy', offer_id, offer_version_id, draft_revision from public.create_structured_offer(
  '20000000-0000-0000-0000-000000000001', 'pets',
  jsonb_build_object('open_ended', true,
    'title','Issue 155 QA Etsy Offer','summary','Handmade enamel pin.',
    'terms','See Etsy listing for full terms.','redemption_instructions','Buy directly on Etsy.',
    'destination_url','https://www.etsy.com/listing/123456789/demo-item',
    'standard_price_minor', 5000, 'scope', jsonb_build_object('kind','all'), 'reward_form','greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind','percent_off','percent_bps',1000),
                                   'certified', jsonb_build_object('kind','percent_off','percent_bps',2000))
  )
);
select is(
  (select offer->>'destination_url' from public.preview_structured_offer((select version_id from t155 where k='etsy'))),
  'https://www.etsy.com/listing/123456789/demo-item',
  'the Etsy product link is stored as its own field'
);

-- Publish it and confirm the public list surfaces the link.
select public.acknowledge_structured_offer_terms((select version_id from t155 where k='etsy'), (select rev from t155 where k='etsy'));
select public.publish_structured_offer((select version_id from t155 where k='etsy'), (select rev from t155 where k='etsy') + 1);

reset role;
set local role anon;
select is(
  (select destination_url from public.public_structured_offers(null,null,null) where offer_id=(select offer_id from t155 where k='etsy')),
  'https://www.etsy.com/listing/123456789/demo-item',
  'anon sees the product link through public_structured_offers'
);

-- A superuser bypassing the RPC still cannot store a non-https image url:
-- the check constraint on the column holds regardless of write path.
reset role;
select throws_ok(
  $$insert into public.offers(organization_id,created_by,market_side,title,summary,category,status,image_urls) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','pets','Direct Insert Bad Image','x','General','draft',array['http://insecure.example.com/a.jpg'])$$,
  '23514','new row for relation "offers" violates check constraint "offers_image_urls_https_only"',
  'the database-level check constraint rejects a non-https image url even bypassing the RPC'
);

-- Revising an offer updates the product link.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
insert into t155 select 'v2', (select offer_id from t155 where k='etsy'), offer_version_id, draft_revision
from public.start_structured_offer_revision((select offer_id from t155 where k='etsy'));
select public.save_structured_offer_draft((select version_id from t155 where k='v2'), (select rev from t155 where k='v2'),
  '{"destination_url":"https://www.etsy.com/listing/999999999/updated-item"}');
select is(
  (select offer->>'destination_url' from public.preview_structured_offer((select version_id from t155 where k='v2'))),
  'https://www.etsy.com/listing/999999999/updated-item',
  'revising an offer updates its product link'
);

select * from finish();
rollback;

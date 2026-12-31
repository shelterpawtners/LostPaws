begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- Org A (20000000-...0001, owned by user 10000000-...0003) is a seeded demo
-- org; the public list excludes demo orgs, so flip that flag for this
-- rolled-back transaction only, same pattern as issue_155's own test.
-- R3b: offers are structured and their side never changes, so the legacy
-- Pet -> RAVE channel-switch checks were retired with offers.channel.
update public.organizations set is_demo=false where id='20000000-0000-0000-0000-000000000001';
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('20000000-0000-0000-0000-000000000001', 'people', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003')
on conflict (organization_id, market_side) do nothing;
create temp table t283(version_id uuid, rev integer, offer_id uuid);
grant all on t283 to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);

-- A People-side offer, matching the hosted vendor offer behind Issue #283.
insert into t283 select offer_version_id, draft_revision, offer_id from public.create_structured_offer(
  '20000000-0000-0000-0000-000000000001', 'people',
  jsonb_build_object('open_ended', true,
    'title','Issue 283 QA Recovery Offer','summary','A People offer.','terms','Terms.',
    'standard_price_minor', 5000, 'scope', jsonb_build_object('kind','all'), 'reward_form','greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind','percent_off','percent_bps',1000),
                                   'certified', jsonb_build_object('kind','percent_off','percent_bps',2000))
  )
);

-- set_partner_offer_image_path: a path matching this offer's own
-- organization/offer id and an allowed extension is accepted immediately,
-- without waiting on a form Save.
select public.set_partner_offer_image_path(
  (select id from public.offers where title='Issue 283 QA Recovery Offer'),
  '20000000-0000-0000-0000-000000000001/'
    || (select id from public.offers where title='Issue 283 QA Recovery Offer')::text
    || '/cover.png'
);
select is(
  (select image_path from public.offers where title='Issue 283 QA Recovery Offer'),
  '20000000-0000-0000-0000-000000000001/'
    || (select id from public.offers where title='Issue 283 QA Recovery Offer')::text
    || '/cover.png',
  'set_partner_offer_image_path attaches a well-formed cover path immediately'
);

-- The other two allowed extensions are accepted too (guards against the
-- literal-backslash regex regression that would reject every real path).
select lives_ok(
  $$select public.set_partner_offer_image_path(
      (select id from public.offers where title='Issue 283 QA Recovery Offer'),
      '20000000-0000-0000-0000-000000000001/' ||
      (select id from public.offers where title='Issue 283 QA Recovery Offer')::text ||
      '/cover.jpg'
    )$$,
  'a .jpg cover path is accepted'
);
select lives_ok(
  $$select public.set_partner_offer_image_path(
      (select id from public.offers where title='Issue 283 QA Recovery Offer'),
      '20000000-0000-0000-0000-000000000001/' ||
      (select id from public.offers where title='Issue 283 QA Recovery Offer')::text ||
      '/cover.webp'
    )$$,
  'a .webp cover path is accepted'
);

-- A path pointing at a different offer id is rejected -- this is the
-- authorization-adjacent guard against one offer's row being pointed at
-- another offer's (or org's) uploaded object.
select throws_ok(
  $$select public.set_partner_offer_image_path(
      (select id from public.offers where title='Issue 283 QA Recovery Offer'),
      '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000000/cover.png'
    )$$,
  '22023', 'Invalid offer image path',
  'a cover path for a different offer id is rejected'
);

-- An unsupported extension is rejected.
select throws_ok(
  $$select public.set_partner_offer_image_path(
      (select id from public.offers where title='Issue 283 QA Recovery Offer'),
      '20000000-0000-0000-0000-000000000001/' ||
      (select id from public.offers where title='Issue 283 QA Recovery Offer')::text ||
      '/cover.gif'
    )$$,
  '22023', 'Invalid offer image path',
  'an unsupported file extension is rejected'
);

-- Publishing surfaces the side and image_path together through the public
-- read path, matching what the People Marketplace/event surfaces query.
select public.acknowledge_structured_offer_terms((select version_id from t283), (select rev from t283));
select public.publish_structured_offer((select version_id from t283), (select rev from t283) + 1);
reset role;
set local role anon;
select is(
  (select image_path from public.public_structured_offers(null,'people',null) where title='Issue 283 QA Recovery Offer'),
  '20000000-0000-0000-0000-000000000001/' || (select offer_id from t283)::text || '/cover.webp',
  'anon sees the published offer under the People side filter with image_path attached'
);

select * from finish();
rollback;

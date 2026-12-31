-- Labelled demo set for the demo rebaseline (#253, #325). PREPARED, NOT RUN.
-- Run only after demo_rebaseline.sql in apply mode, with the same founder approval.
--
-- * Creates three labelled demo businesses ("Demo · ..."), their sides, a small
--   catalog, published profiles and published offers, through the same
--   operations the app uses (save_partner_profile, the structured offer
--   builder, the catalog operations). R3b: offers are structured; the demo
--   benefit values below are labelled demo data, not partner pricing.
-- * Creates no login, no pet and no claim: every login is kept as it is, and
--   Guardians add their own pets.
-- * Every row is demo-flagged (is_demo = true), so today's demo isolation keeps
--   it out of the public Marketplace and directory. Whether the live site should
--   show demo content with a label is a founder decision (#355 PARKED).
-- * Idempotent: running it twice changes nothing (fixed ids, existence checks).
--
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -v demo_owner=<profile uuid> -f supabase/rebaseline/demo_seed.sql
-- demo_owner: the account that owns the demo businesses (#355 CLAUDE-7: the
-- founder's administrator account is the recommended owner).

\set ON_ERROR_STOP on
begin;
select set_config('rebaseline.demo_owner', :'demo_owner', true);

do $seed$
declare
  v_owner uuid := nullif(current_setting('rebaseline.demo_owner'), '')::uuid;
  v_org record;
  v_version uuid;
  v_rev integer;
  v_updated timestamptz;
begin
  if v_owner is null or not exists (select 1 from public.profiles p where p.id = v_owner) then
    raise exception 'demo_owner must be an existing profile id';
  end if;
  -- Act as the owner so the app's own operations run with their checks.
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  for v_org in
    select * from (values
      ('2d0e0000-0000-4000-8000-000000000001'::uuid, 'Demo · Paws & Suds Grooming', 'pet_business', 'pet_business', 'pets',
       'Self-service dog wash and full grooming. Demo business for testing.', 'physical', 'Detroit', 'MI'),
      ('2d0e0000-0000-4000-8000-000000000002'::uuid, 'Demo · Corner Coffee Co.', 'pet_business', 'service_provider', 'people',
       'Neighbourhood coffee shop that thanks shelter adopters. Demo business for testing.', 'physical', 'Ferndale', 'MI'),
      ('2d0e0000-0000-4000-8000-000000000003'::uuid, 'Demo · Metro Detroit Shelter', 'shelter', 'shelter', null,
       'Demo shelter for testing adoption verification.', 'physical', 'Detroit', 'MI')
    ) x(id, name, org_type, type_code, side, description, model, city, region)
  loop
    if exists (select 1 from public.organizations o where o.id = v_org.id) then
      continue;
    end if;
    insert into public.organizations(id, created_by, organization_type, organization_type_code, public_name, status, is_demo)
    values (v_org.id, v_owner, v_org.org_type::public.organization_type, v_org.type_code, v_org.name, 'active', true);
    insert into public.organization_memberships(organization_id, user_id, role, status)
    values (v_org.id, v_owner, 'owner', 'active')
    on conflict (organization_id, user_id) do update set role = 'owner', status = 'active';
    insert into public.organization_locations(organization_id, location_type, street_address_1, city, state_province,
                                              postal_code, is_primary, created_by, is_demo, address_confirmed_at)
    values (v_org.id, 'physical', '100 Demo Street', v_org.city, v_org.region, '48201', true, v_owner, true, now());
    if v_org.side is not null then
      perform public.set_organization_market_side(v_org.id, v_org.side, 'activate', 'Demo rebaseline');
    end if;
    if v_org.org_type <> 'shelter' then
      select profile_updated_at into v_updated from public.save_partner_profile(v_org.id,
        jsonb_build_object('public_description', v_org.description, 'business_model', v_org.model,
                           'organization', jsonb_build_object('website_url', 'https://example.org')),
        null, 'publish');
    end if;
  end loop;

  -- Pets-side catalog and offer (Paws & Suds)
  if not exists (select 1 from public.offers o where o.organization_id = '2d0e0000-0000-4000-8000-000000000001') then
    perform public.create_catalog_item_group('2d0e0000-0000-4000-8000-000000000001', 'pets', 'Grooming', null, 0,
                                             '2d0e1000-0000-4000-8000-000000000001');
    perform public.create_catalog_item('2d0e0000-0000-4000-8000-000000000001', 'pets', 'Full groom', 'service',
      (select g.id from public.catalog_item_groups g where g.organization_id = '2d0e0000-0000-4000-8000-000000000001' and g.name = 'Grooming'),
      null, 'active', '2d0e1000-0000-4000-8000-000000000002');
    perform public.create_catalog_item('2d0e0000-0000-4000-8000-000000000001', 'pets', 'Self-service wash', 'service',
      null, null, 'active', '2d0e1000-0000-4000-8000-000000000003');
    select c.offer_version_id, c.draft_revision into v_version, v_rev
    from public.create_structured_offer('2d0e0000-0000-4000-8000-000000000001', 'pets', jsonb_build_object(
      'title', 'Demo: 20% off your first groom', 'summary', 'For adopted shelter pets. Demo offer for testing.',
      'terms', 'Demo offer. Not redeemable.', 'redemption_instructions', 'Show your code at the desk.',
      'applicability', 'all_organization_locations', 'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'),
      'reward_form', 'greater_value',
      'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000),
                                     'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2500))),
      '2d0e2000-0000-4000-8000-000000000001') c;
    perform public.acknowledge_structured_offer_terms(v_version, v_rev);
    perform public.publish_structured_offer(v_version, v_rev + 1);
  end if;

  -- People-side catalog and offer (Corner Coffee)
  if not exists (select 1 from public.offers o where o.organization_id = '2d0e0000-0000-4000-8000-000000000002') then
    perform public.create_catalog_item('2d0e0000-0000-4000-8000-000000000002', 'people', 'Any drink', 'product',
      null, null, 'active', '2d0e1000-0000-4000-8000-000000000004');
    select c.offer_version_id, c.draft_revision into v_version, v_rev
    from public.create_structured_offer('2d0e0000-0000-4000-8000-000000000002', 'people', jsonb_build_object(
      'title', 'Demo: free drink for new adopters', 'summary', 'Thank-you drink for shelter adopters. Demo offer for testing.',
      'terms', 'Demo offer. Not redeemable.', 'applicability', 'all_organization_locations',
      'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'certified_only',
      'benefits', jsonb_build_object('certified', jsonb_build_object('kind', 'free_item', 'reward_quantity', 1,
                                                                     'free_item_label', 'Any drink'))),
      '2d0e2000-0000-4000-8000-000000000002') c;
    perform public.acknowledge_structured_offer_terms(v_version, v_rev);
    perform public.publish_structured_offer(v_version, v_rev + 1);
  end if;

  if exists (select 1 from public.organizations o where o.id in ('2d0e0000-0000-4000-8000-000000000001',
             '2d0e0000-0000-4000-8000-000000000002', '2d0e0000-0000-4000-8000-000000000003') and not o.is_demo)
     or exists (select 1 from public.offers o where o.organization_id in ('2d0e0000-0000-4000-8000-000000000001',
             '2d0e0000-0000-4000-8000-000000000002') and not o.is_demo) then
    raise exception 'A demo row is not demo-flagged; aborting';
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_owner, 'platform.demo_seed', 'platform', null, 'success', jsonb_build_object('organizations', 3));
end
$seed$;

select o.public_name, o.is_demo, count(f.id) as offers
from public.organizations o left join public.offers f on f.organization_id = o.id
where o.id in ('2d0e0000-0000-4000-8000-000000000001', '2d0e0000-0000-4000-8000-000000000002', '2d0e0000-0000-4000-8000-000000000003')
group by o.public_name, o.is_demo order by 1;

commit;

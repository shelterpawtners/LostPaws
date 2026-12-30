begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

set local role postgres;

insert into public.organizations(
  id,created_by,organization_type,organization_type_code,public_name,status,is_demo
) values (
  '22000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000003',
  'pet_business','pet_business','Launch Real PetBiz','active',false
);

insert into public.organization_memberships(organization_id,user_id,role,status)
values (
  '22000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000003',
  'owner','active'
);

insert into public.organization_partner_profiles(
  organization_id,public_description,business_model,publication_status
) values
  ('22000000-0000-0000-0000-000000000001','A real launch-visible profile.','online','published'),
  ('20000000-0000-0000-0000-000000000001','A QA-only demo profile.','online','published')
on conflict (organization_id) do update
set public_description=excluded.public_description,
    business_model=excluded.business_model,
    publication_status=excluded.publication_status;

insert into public.organization_private_contacts(
  organization_id,primary_contact_email,operational_contact_email
) values (
  '22000000-0000-0000-0000-000000000001',
  'private-launch@example.invalid',
  'ops-launch@example.invalid'
);

set local role anon;
select is(
  (select count(*)::bigint from public.public_partner_directory() where organization_id='20000000-0000-0000-0000-000000000001'),
  0::bigint,
  'published demo organization is excluded from the public directory'
);
select is(
  public.public_partner_profile_details('20000000-0000-0000-0000-000000000001'),
  null::jsonb,
  'published demo organization is excluded from direct public profile lookup'
);
select is(
  (select count(*)::bigint from public.public_partner_directory() where organization_id='22000000-0000-0000-0000-000000000001'),
  1::bigint,
  'published non-demo organization remains visible in the public directory'
);
select ok(
  public.public_partner_profile_details('22000000-0000-0000-0000-000000000001') is not null,
  'published non-demo organization remains available through public profile details'
);
select ok(
  not (public.public_partner_profile_details('22000000-0000-0000-0000-000000000001') ? 'primary_contact_email'),
  'public non-demo profile details still exclude private contacts'
);

-- R3b: offers are structured. Both businesses take part on the Pets side.
reset role;
set local role postgres;
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by)
select o.id, 'pets', 'active', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003' from public.organizations o
where o.id in ('20000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001')
on conflict (organization_id, market_side) do nothing;
create temp table launch_offer_ids(kind text primary key, offer_id uuid, version_id uuid, rev integer);
grant all on launch_offer_ids to authenticated;
-- The temp table only carries test IDs. Anon may read it so the assertions can
-- switch to the true public role without accidentally testing temp-table ACLs.
grant select on launch_offer_ids to anon;
create function pg_temp.launch_offer(p_kind text, p_org uuid, p_title text) returns void language plpgsql as $f$
declare v uuid; r integer;
begin
  select offer_version_id, draft_revision into v, r from public.create_structured_offer(p_org, 'pets', jsonb_build_object('open_ended', true, 
    'title', p_title, 'summary', 'Launch test offer.', 'terms', 'Launch regression terms.', 'redemption_instructions', 'Show the code.',
    'standard_price_minor', 5000, 'scope', jsonb_build_object('kind', 'all'), 'reward_form', 'greater_value',
    'benefits', jsonb_build_object('standard', jsonb_build_object('kind', 'percent_off', 'percent_bps', 1000),
                                   'certified', jsonb_build_object('kind', 'percent_off', 'percent_bps', 2000))));
  insert into launch_offer_ids values (p_kind, (select offer_id from public.offer_versions where id = v), v, r);
end $f$;
create function pg_temp.launch_publish(p_kind text) returns void language plpgsql as $f$
declare x record;
begin
  select * into x from launch_offer_ids where kind = p_kind;
  perform public.acknowledge_structured_offer_terms(x.version_id, x.rev);
  perform public.publish_structured_offer(x.version_id, x.rev + 1);
end $f$;
grant execute on function pg_temp.launch_offer(text, uuid, text), pg_temp.launch_publish(text) to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',true);
select pg_temp.launch_offer('demo', '20000000-0000-0000-0000-000000000001', 'Launch isolation demo offer');
select pg_temp.launch_offer('real', '22000000-0000-0000-0000-000000000001', 'Launch isolation real offer');

select ok(
  (select is_demo from public.offers where id=(select offer_id from launch_offer_ids where kind='demo')),
  'offer created under a demo organization inherits is_demo=true'
);
select ok(
  not (select is_demo from public.offers where id=(select offer_id from launch_offer_ids where kind='real')),
  'offer created under a non-demo organization keeps is_demo=false'
);

select pg_temp.launch_publish('demo');
select pg_temp.launch_publish('real');

set local role anon;
select is(
  (select count(*)::bigint from public.public_structured_offers() where offer_id=(select offer_id from launch_offer_ids where kind='demo')),
  0::bigint,
  'published demo offer never appears in public Marketplace results'
);
select is(
  (select count(*)::bigint from public.public_structured_offers() where offer_id=(select offer_id from launch_offer_ids where kind='real')),
  1::bigint,
  'published non-demo offer remains visible in public Marketplace results'
);

select * from finish();
rollback;

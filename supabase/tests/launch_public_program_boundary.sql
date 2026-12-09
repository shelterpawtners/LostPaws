-- Public programs and community resources after R3b (#355 CLAUDE-14, founder:
-- "End them"). They are no longer offers: the legacy public list and claim
-- that carried them are removed, their ended rows stay as history, and the
-- database refuses any live one. Synthetic data only; everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

set local role postgres;
insert into public.organizations(
  id,created_by,organization_type,public_name,status,is_demo
) values (
  '23000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000005',
  'pet_business',
  'Launch Public Program Source',
  'active',
  false
);
insert into public.organization_market_sides(organization_id, market_side, status, activated_by, status_changed_by) values
  ('23000000-0000-0000-0000-000000000001', 'pets', 'active', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000005');

select throws_ok(
  $$insert into public.offers(organization_id,created_by,market_side,title,summary,category,classification,destination_url,status,published_at)
    values ('23000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','pets','Launch public benefit',
            'Official third-party public benefit.','adoption_support','public_program','https://example.org/program','active',now())$$,
  '23514', null,
  'a live public program cannot be stored as an offer'
);
select throws_ok(
  $$insert into public.offers(organization_id,created_by,market_side,title,summary,category,classification,destination_url,status)
    values ('23000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','pets','Launch community resource',
            'Official third-party community resource.','adoption_support','community','https://example.org/resource','draft')$$,
  '23514', null,
  'a community resource cannot be drafted as an offer'
);

-- Ended history is kept and stays ended.
insert into public.offers(id,organization_id,created_by,market_side,title,summary,category,classification,destination_url,status)
values ('23000000-0000-0000-0000-000000000011','23000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000005','pets',
        'Ended public benefit','Kept as history.','adoption_support','public_program','https://example.org/program','expired');
select is(
  (select status::text from public.offers where id = '23000000-0000-0000-0000-000000000011'),
  'expired',
  'an ended public program stays as history'
);
select throws_ok(
  $$update public.offers set status = 'active' where id = '23000000-0000-0000-0000-000000000011'$$,
  '23514', null,
  'an ended public program cannot be made live again'
);

set local role anon;
select is(
  (select count(*)::bigint from public.public_structured_offers() where offer_id = '23000000-0000-0000-0000-000000000011'),
  0::bigint,
  'public programs are not in the public Marketplace list'
);
select ok(
  has_function_privilege('anon','public.public_structured_offers(uuid,text,uuid,uuid)','EXECUTE'),
  'anonymous users retain read access to the public Marketplace RPC'
);

select * from finish();
rollback;

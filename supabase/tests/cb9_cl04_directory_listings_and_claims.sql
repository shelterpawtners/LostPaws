-- R5 CB9 (#442): CL-04 directory listings and verified ownership claims
-- (approved on #400). Every access-matrix row and rejection in the contract.
-- Synthetic data only; everything is rolled back.
-- Actors: 10..01 claimant A, 10..02 claimant B, 10..03 owner of another
-- business, 10..05 platform administrator, 10..06 owner of Demo PetBiz B.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

-- Privileges: no direct client writes, evidence private, RPC surface.
select ok(not has_table_privilege('anon', 'public.organization_directory_listings', 'select'), 'anon cannot read the listing table');
select ok(not has_table_privilege('authenticated', 'public.organization_directory_listings', 'insert')
          and not has_table_privilege('authenticated', 'public.organization_directory_listings', 'update')
          and not has_table_privilege('authenticated', 'public.organization_directory_listings', 'delete'),
  'clients cannot write listings directly');
select ok(not has_table_privilege('authenticated', 'private.organization_claim_evidence', 'select'), 'claim evidence is not readable by clients');
select ok(has_function_privilege('anon', 'public.public_directory_listings(text,text,text,text,integer,text[],integer)', 'execute'),
  'anon can read public listings');
select ok(not has_function_privilege('anon', 'public.submit_organization_claim(uuid,text,text)', 'execute')
          and not has_function_privilege('anon', 'public.attach_claim_evidence(uuid,text,text)', 'execute')
          and not has_function_privilege('anon', 'public.withdraw_organization_claim(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.review_organization_claim(uuid,text,text,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'public.upsert_directory_listing(jsonb)', 'execute')
          and not has_function_privilege('anon', 'public.set_directory_listing_status(uuid,text,text,uuid)', 'execute')
          and not has_function_privilege('anon', 'public.claim_evidence_for_review(uuid)', 'execute'),
  'anon cannot claim, review or curate');

create temp table t_ids(k text primary key, v uuid);
grant all on t_ids to authenticated, anon;

-- Curation: administrators only.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.upsert_directory_listing('{"display_name":"X","organization_type_code":"pet_business"}')$$,
  '42501', 'Platform administrators only', 'a non-administrator cannot add a listing');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select k, public.upsert_directory_listing(j) from (values
  ('l1', '{"display_name":"Fern Grooming","organization_type_code":"pet_business","category_code":"grooming","city":"Royal Oak","state_province":"MI","postal_code":"48067","street_address_1":"1 Main St","website_url":"https://fern.example","source_reference":"cb9-1"}'::jsonb),
  ('l2', '{"display_name":"Oak Vet Clinic","organization_type_code":"veterinary_provider","category_code":"health","city":"Royal Oak","state_province":"MI","postal_code":"48067"}'),
  ('l3', '{"display_name":"Demo Listing","organization_type_code":"pet_business","city":"Royal Oak","is_demo":true}'),
  ('l5', '{"display_name":"Oak Vet","organization_type_code":"veterinary_provider","city":"Royal Oak","postal_code":"48073"}'),
  ('l6', '{"display_name":"Admin Own Shop","organization_type_code":"pet_business","city":"Ferndale"}')) x(k, j);
select is((select count(*)::integer from public.organization_directory_listings where id in (select v from t_ids)), 5,
  'an administrator adds listings and reads them directly');
select throws_ok($$select public.upsert_directory_listing('{"display_name":"fern  grooming!","organization_type_code":"pet_business","postal_code":"48067"}')$$,
  '23505', null, 'the same normalized name and postal code cannot be listed twice');
select ok((select provenance_code = 'platform_admin' and s.code = 'manual'
           from public.organization_directory_listings l join public.source_systems s on s.id = l.source_system_id
           where l.id = (select v from t_ids where k = 'l1')), 'manual listings record their source and provenance');
set local role postgres;
select ok(exists(select 1 from private.audit_events where target_id = (select v from t_ids where k = 'l1') and action = 'directory_listing.create'),
  'listing creation is audited');
set local role authenticated;

-- Public read: live listings only, no demo, nothing participating yet.
set local role anon;
select results_eq($$select display_name, category, listing_status, organization_id, is_participating
                    from public.public_directory_listings(p_city => 'royal oak') order by display_name$$,
  $$values ('Fern Grooming'::text, 'Grooming'::text, 'unclaimed'::text, null::uuid, false),
           ('Oak Vet', null, 'unclaimed', null, false),
           ('Oak Vet Clinic', 'Health', 'unclaimed', null, false)$$,
  'anonymous visitors see live listings, never demo listings, none participating');
select is((select array_agg(display_name order by display_name) from public.public_directory_listings(p_query => 'oak vet')),
  array['Oak Vet', 'Oak Vet Clinic'], 'name search ignores case and punctuation');
select throws_ok($$select * from public.submit_organization_claim((select v from t_ids where k = 'l1'), 'Owner')$$,
  '42501', null, 'an anonymous visitor cannot claim');

-- Claimant A claims Fern Grooming; B competes.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'ra', request_id from public.submit_organization_claim((select v from t_ids where k = 'l1'), 'Owner', 'I run the shop.');
select is((select listing_status from public.public_directory_listings(p_query => 'fern')), 'claim_pending', 'a claim makes the listing claim_pending');
select results_eq($$select request_id, changed from public.submit_organization_claim((select v from t_ids where k = 'l1'), 'Owner')$$,
  $$select v, false from t_ids where k = 'ra'$$, 'claiming again returns the same pending claim, unchanged');
select is((select count(*)::integer from public.organization_memberships where user_id = '10000000-0000-0000-0000-000000000001'), 0,
  'a pending claim grants no membership');
select throws_ok($$insert into public.organization_access_requests(directory_listing_id, requester_id, request_type)
                   values ((select v from t_ids where k = 'l2'), '10000000-0000-0000-0000-000000000001', 'ownership_claim')$$,
  '42501', null, 'a listing claim cannot be written directly');
select lives_ok($$insert into public.organization_access_requests(organization_id, requester_id, request_type)
                  values ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'membership')$$,
  'existing organization access requests keep their direct client path');
select lives_ok($$insert into t_ids select 'ea', public.attach_claim_evidence((select v from t_ids where k = 'ra'), 'business_license', '10000000-0000-0000-0000-000000000001/license.pdf')$$,
  'the claimant attaches evidence from their own folder');
select throws_ok($$select public.attach_claim_evidence((select v from t_ids where k = 'ra'), 'business_license', '10000000-0000-0000-0000-000000000002/license.pdf')$$,
  '22023', null, 'evidence must come from the claimant''s own folder');
select throws_ok($$select * from private.organization_claim_evidence$$, '42501', null, 'the claimant cannot read evidence back');
select throws_ok($$select * from public.claim_evidence_for_review((select v from t_ids where k = 'ra'))$$, '42501', null,
  'the claimant cannot use the review read');
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'ra'), 'approve', 'document_review')$$,
  '42501', 'Platform administrators only', 'the claimant cannot approve their own claim');

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rb', request_id from public.submit_organization_claim((select v from t_ids where k = 'l1'), 'Manager');
select isnt((select v from t_ids where k = 'rb'), (select v from t_ids where k = 'ra'), 'a competing claim by someone else stays separate and pending');
select is((select count(*)::integer from public.organization_access_requests where id = (select v from t_ids where k = 'ra')), 0,
  'a claimant cannot read another person''s claim');
select throws_ok($$select public.attach_claim_evidence((select v from t_ids where k = 'ra'), 'other', '10000000-0000-0000-0000-000000000002/x.pdf')$$,
  '42501', null, 'a claimant cannot add evidence to someone else''s claim');
select is((select count(*)::integer from public.organization_directory_listings), 0, 'non-administrators read no listing rows directly');

-- Administrator approves A: a draft organization, A its owner, B superseded.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq($$select evidence_kind, storage_path from public.claim_evidence_for_review((select v from t_ids where k = 'ra'))$$,
  $$values ('business_license'::text, '10000000-0000-0000-0000-000000000001/license.pdf'::text)$$, 'the administrator reads the evidence');
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'ra'), 'approve')$$,
  '22023', null, 'approval records how the claimant was verified');
insert into t_ids select 'orga', organization_id from public.review_organization_claim((select v from t_ids where k = 'ra'), 'approve', 'business_email_domain', 'Domain matched and reviewed');
set local role postgres;
select ok((select status = 'draft' and created_by = '10000000-0000-0000-0000-000000000001' and public_name = 'Fern Grooming'
                  and organization_type_code = 'pet_business' and website_url = 'https://fern.example' and not is_demo
           from public.organizations where id = (select v from t_ids where k = 'orga')),
  'approval creates the organization from the listing as a draft (P-CL04-2)');
set local role authenticated;
select ok((select city = 'Royal Oak' and is_primary from public.organization_locations where organization_id = (select v from t_ids where k = 'orga'))
          and exists(select 1 from public.organization_categories oc join public.partner_categories c on c.id = oc.category_id
                     where oc.organization_id = (select v from t_ids where k = 'orga') and c.code = 'grooming' and oc.is_primary),
  'the listing''s location and category carry over');
set local role postgres;
select results_eq($$select role, status from public.organization_memberships where user_id = '10000000-0000-0000-0000-000000000001'$$,
  $$values ('owner'::text, 'active'::text)$$, 'the claimant becomes the active owner of that organization only');
set local role authenticated;
select results_eq($$select status, verification_method from public.organization_access_requests
                    where id in (select v from t_ids where k in ('ra', 'rb')) order by status$$,
  $$values ('approved'::text, 'business_email_domain'::text), ('superseded', null)$$,
  'the claim is approved with its method; the competing claim is superseded');
set local role postgres;
select ok(exists(select 1 from private.audit_events where action = 'organization_claim.approve'
                 and target_id = (select v from t_ids where k = 'l1') and context->>'organization_id' = (select v from t_ids where k = 'orga')::text),
  'approval is audited');
set local role authenticated;
select results_eq($$select changed from public.review_organization_claim((select v from t_ids where k = 'ra'), 'approve', 'business_email_domain')$$,
  $$values (false)$$, 'repeating the approval changes nothing');
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'ra'), 'decline', null, 'Changed mind')$$,
  '23514', 'This claim is already approved', 'a decided claim cannot be decided the other way');

set local role anon;
select results_eq($$select listing_status, organization_id, is_participating from public.public_directory_listings(p_query => 'fern')$$,
  $$select 'claimed'::text, v, false from t_ids where k = 'orga'$$,
  'a claimed listing names its organization but is not participating while the organization is a draft');

-- Claiming a claimed listing; cross-tenant isolation for the new owner.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.submit_organization_claim((select v from t_ids where k = 'l1'), 'Owner')$$,
  '23514', 'This business is already managed. Ask its team for access', 'a claimed listing cannot be claimed again');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select ok(private.can_manage_org((select v from t_ids where k = 'orga'), array['owner'])
          and not private.can_manage_org('20000000-0000-0000-0000-000000000003', array['owner', 'administrator', 'publisher', 'member']),
  'the new owner manages only the claimed organization');
select is((select count(*)::integer from public.offer_versions v join public.offers o on o.id = v.offer_id
           where o.organization_id <> (select v from t_ids where k = 'orga') and v.status = 'draft'), 0,
  'other businesses'' draft offers stay invisible to the new owner');

-- Withdraw and decline return the listing to unclaimed.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rw', request_id from public.submit_organization_claim((select v from t_ids where k = 'l2'), 'Owner');
select results_eq($$select changed from public.withdraw_organization_claim((select v from t_ids where k = 'rw'))$$, $$values (true)$$,
  'the claimant withdraws their claim');
select results_eq($$select changed from public.withdraw_organization_claim((select v from t_ids where k = 'rw'))$$, $$values (false)$$,
  'withdrawing again changes nothing');
select is((select listing_status from public.public_directory_listings(p_query => 'oak vet clinic')), 'unclaimed',
  'with no pending claim the listing is unclaimed again');
insert into t_ids select 'rd', request_id from public.submit_organization_claim((select v from t_ids where k = 'l2'), 'Owner');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'rd'), 'decline')$$,
  '22023', null, 'a decline needs a note');
select results_eq($$select status, changed from public.review_organization_claim((select v from t_ids where k = 'rd'), 'decline', null, 'Could not verify')$$,
  $$values ('declined'::text, true)$$, 'the administrator declines with a note');
select is((select listing_status from public.organization_directory_listings where id = (select v from t_ids where k = 'l2')), 'unclaimed',
  'a declined claim returns the listing to unclaimed');

-- Approve by linking an existing organization (after duplicate review).
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rl', request_id from public.submit_organization_claim((select v from t_ids where k = 'l2'), 'Owner');
insert into t_ids select 'rx', request_id from public.submit_organization_claim((select v from t_ids where k = 'l5'), 'Owner');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq($$select status, organization_id from public.review_organization_claim((select v from t_ids where k = 'rl'), 'approve', 'platform_known', null, '20000000-0000-0000-0000-000000000003')$$,
  $$values ('approved'::text, '20000000-0000-0000-0000-000000000003'::uuid)$$, 'approval can link an existing organization');
set local role postgres;
select is((select role from public.organization_memberships where organization_id = '20000000-0000-0000-0000-000000000003'
           and user_id = '10000000-0000-0000-0000-000000000002'), 'owner', 'the claimant owns the linked organization');
set local role authenticated;
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'rx'), 'approve', 'platform_known', null, (select v from t_ids where k = 'orga'))$$,
  '23514', 'That organization already has a listing', 'an organization cannot be linked to two listings');

-- An administrator cannot approve their own claim.
insert into t_ids select 'rs', request_id from public.submit_organization_claim((select v from t_ids where k = 'l6'), 'Owner');
select throws_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'rs'), 'approve', 'platform_known')$$,
  '42501', 'You cannot review your own claim', 'an administrator cannot approve their own claim');

-- Suppress, restore and merge.
select results_eq($$select listing_status, changed from public.set_directory_listing_status((select v from t_ids where k = 'l5'), 'suppressed', 'Closed business')$$,
  $$values ('suppressed'::text, true)$$, 'the administrator suppresses a listing');
select is((select status from public.organization_access_requests where id = (select v from t_ids where k = 'rx')), 'declined',
  'suppressing declines its open claims');
set local role anon;
select is((select count(*)::integer from public.public_directory_listings(p_query => 'oak vet') where display_name = 'Oak Vet'), 0,
  'suppressed listings never appear publicly');
set local role authenticated;
select results_eq($$select listing_status from public.set_directory_listing_status((select v from t_ids where k = 'l5'), 'visible', 'Reopened')$$,
  $$values ('unclaimed'::text)$$, 'restoring a suppressed, unclaimed listing makes it unclaimed');
select throws_ok($$select * from public.set_directory_listing_status((select v from t_ids where k = 'l5'), 'merged', 'Duplicate')$$,
  '22023', null, 'a merge names the listing it merges into');
select results_eq($$select listing_status from public.set_directory_listing_status((select v from t_ids where k = 'l5'), 'merged', 'Duplicate of Oak Vet Clinic', (select v from t_ids where k = 'l2'))$$,
  $$values ('merged'::text)$$, 'the administrator merges a duplicate listing');
set local role anon;
select is((select array_agg(display_name) from public.public_directory_listings(p_query => 'oak vet')), array['Oak Vet Clinic'],
  'merged listings never appear publicly');

select * from finish();
rollback;

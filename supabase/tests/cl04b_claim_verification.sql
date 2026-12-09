-- R5 CB14 (#442): CL-04B ownership-claim verification by email PIN, per the
-- pgTAP plan in docs/data/CLAIM-VERIFICATION-CL-04B.md. Synthetic data only;
-- everything is rolled back.
-- Actors: 10..01 claimant A, 10..02 claimant B, 10..03 member of a demo
-- organization, 10..05 platform administrator; 30..01-30..09 extra claimants
-- created here (30..08 is a brand-new account).
begin;
create extension if not exists pgtap with schema extensions;
select plan(116);

create temp table t_ids(k text primary key, v uuid);
create temp table t_pins(k text primary key, pin text);
grant all on t_ids, t_pins to authenticated, anon, service_role;

insert into auth.users(instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                       raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('30000000-0000-0000-0000-00000000000' || n)::uuid, 'authenticated',
       'authenticated', 'cl04b-' || n || '@example.invalid', 'x', now(), '{}',
       jsonb_build_object('full_name', 'Claimant ' || n, 'onboarding_type', 'guardian'),
       case when n = 8 then now() else now() - interval '30 days' end, now()
from generate_series(1, 9) n;
update auth.users set created_at = now() - interval '30 days' where id::text like '10000000-0000-0000-0000-00000000000%';

-------------------------------------------------------------------------------
-- 1. Schema, privileges and normalization
-------------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'private.organization_claim_verifications', 'select')
          and not has_table_privilege('anon', 'private.organization_claim_verifications', 'select')
          and not has_table_privilege('authenticated', 'private.organization_claim_pin_sends', 'select')
          and not has_table_privilege('anon', 'private.organization_claim_pin_sends', 'select')
          and not has_table_privilege('authenticated', 'private.claim_shared_email_domains', 'select'),
  'verification tables are not readable by clients');
select ok(not has_table_privilege('service_role', 'private.organization_claim_verifications', 'select')
          and not has_table_privilege('service_role', 'private.organization_claim_pin_sends', 'insert')
          and not has_table_privilege('service_role', 'private.organization_claim_verifications', 'update'),
  'the service role has no direct table grants, only RPCs');
select ok(has_function_privilege('service_role', 'public.issue_claim_pin(uuid,text)', 'execute')
          and has_function_privilege('service_role', 'public.record_claim_pin_delivery(uuid,text,text,text,text)', 'execute')
          and has_function_privilege('service_role', 'public.record_provider_check(uuid,uuid,boolean)', 'execute'),
  'the service role issues PINs and records delivery');
select ok(not has_function_privilege('authenticated', 'public.issue_claim_pin(uuid,text)', 'execute')
          and not has_function_privilege('authenticated', 'public.record_claim_pin_delivery(uuid,text,text,text,text)', 'execute')
          and not has_function_privilege('authenticated', 'public.record_provider_check(uuid,uuid,boolean)', 'execute')
          and not has_function_privilege('anon', 'public.issue_claim_pin(uuid,text)', 'execute'),
  'clients cannot issue PINs, record delivery or record provider checks');
select ok(not has_function_privilege('anon', 'public.begin_claim_verification(uuid,text,text,text,text,text)', 'execute')
          and not has_function_privilege('anon', 'public.confirm_claim_pin(uuid,text)', 'execute')
          and not has_function_privilege('anon', 'public.request_claim_pin_resend(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.claim_verification_status(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.claim_review_queue()', 'execute')
          and has_function_privilege('authenticated', 'public.begin_claim_verification(uuid,text,text,text,text,text)', 'execute'),
  'anonymous visitors cannot verify; signed-in claimants can');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and pg_get_function_result(p.oid) ~ 'pin_hash'),
  'no public RPC returns a PIN hash');
select ok(not has_function_privilege('authenticated', 'private.cl04_approve_claim(uuid,uuid,text,text,uuid,uuid)', 'execute'),
  'the shared approval core is private');

select results_eq($$select private.cl04b_website_domain(u) from (values
                      ('https://www.FernsGrooming.test/about?x=1'), ('http://fernsgrooming.test:8080'),
                      ('https://owner@shop.fernsgrooming.test/#a'), ('https://fernsgrooming.test.'), (''), (null)) x(u)$$,
  $$values ('fernsgrooming.test'::text), ('fernsgrooming.test'), ('shop.fernsgrooming.test'), ('fernsgrooming.test'),
           (null), (null)$$,
  'website_domain drops scheme, www, credentials, port, path and a trailing dot');
select results_eq($$select private.cl04b_normalize_us_phone(p) from (values
                      ('(248) 398-1234'), ('1-248-398-1234'), ('+1 248.398.1234'), ('248-398-1234 x12'), ('248-FERN-123'),
                      ('+44 20 7946 0958'), ('248-555-0142'), ('911-398-1234'), ('248-411-1234'), ('123-398-1234'),
                      ('398-1234')) x(p)$$,
  $$values ('+12483981234'::text), ('+12483981234'), ('+12483981234'), (null), (null), (null), (null), (null), (null),
           (null), (null)$$,
  'public_phone_e164 accepts 10 or 11 US digits and rejects extensions, letters, other countries, N11 and 555-01xx');
select results_eq($$select private.cl04b_domain_eligible(d) from (values
                      ('fernsgrooming.test'), ('facebook.com'), ('barkbakery.wixsite.com'), ('gmail.com'), ('m.facebook.com'),
                      ('10.0.0.1'), (null)) x(d)$$,
  $$values (true), (false), (false), (false), (false), (false), (false)$$,
  'shared hosts, site builders, free mail, their subdomains and IP hosts are not eligible domains');

-- Listings (administrator curation).
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
insert into t_ids select k, public.upsert_directory_listing(j || '{"organization_type_code":"pet_business","city":"Royal Oak","state_province":"MI"}'::jsonb || j)
from (values
  ('fern', '{"display_name":"Fern''s Grooming","street_address_1":"100 N Main St","postal_code":"48067","website_url":"https://www.fernsgrooming.test/about","public_email":" Hello@FernsGrooming.test ","public_phone":"(248) 398-1001","category_code":"grooming"}'::jsonb),
  ('dom', '{"display_name":"Oak Paws Supply","street_address_1":"200 W 4th St","postal_code":"48067","website_url":"https://oakpaws.test","public_phone":"(248) 398-1002"}'),
  ('fb', '{"display_name":"Bark Bakery","street_address_1":"300 S Washington Ave","postal_code":"48067","website_url":"https://www.facebook.com/barkbakery"}'),
  ('none', '{"display_name":"Whisker Walkers","street_address_1":"400 E 11 Mile Rd","postal_code":"48067"}'),
  ('shelter', '{"display_name":"Royal Oak Animal Haven","organization_type_code":"shelter","street_address_1":"500 Catalpa Dr","postal_code":"48073","public_email":"adopt@oakhaven.test"}'),
  ('lock', '{"display_name":"Tail Trimmers","street_address_1":"600 Woodward Ave","postal_code":"48073","public_email":"desk@tailtrimmers.test"}'),
  ('race', '{"display_name":"Paw Spa","street_address_1":"700 Crooks Rd","postal_code":"48073","public_email":"spa@pawspa.test"}'),
  ('chg', '{"display_name":"Kibble Corner","street_address_1":"800 Rochester Rd","postal_code":"48073","public_email":"kc@kibblecorner.test"}'),
  ('sh1', '{"display_name":"Leash Lab","street_address_1":"900 Main St","postal_code":"48067","public_email":"lab@leashlab.test","public_phone":"248-398-1099"}'),
  ('sh2', '{"display_name":"Leash Lab Ferndale","city":"Ferndale","street_address_1":"1 Nine Mile Rd","postal_code":"48220","public_phone":"(248) 398-1099"}'),
  ('dup', '{"display_name":"Demo PetBiz A","street_address_1":"10 Elm St","postal_code":"48067","public_email":"a@demopetbiz.test"}'),
  ('inc', '{"display_name":"No Street Pets","postal_code":"48067","public_email":"x@nostreet.test"}'),
  ('demo', '{"display_name":"Fetch Friends","street_address_1":"20 Elm St","postal_code":"48067","public_email":"ff@fetchfriends.test"}'),
  ('new', '{"display_name":"Purr Parlor","street_address_1":"30 Elm St","postal_code":"48067","public_email":"pp@purrparlor.test"}'),
  ('vel0', '{"display_name":"Hound House East","street_address_1":"41 Elm St","postal_code":"48067"}'),
  ('vel', '{"display_name":"Hound House","street_address_1":"40 Elm St","postal_code":"48067","public_email":"hh@houndhouse.test"}'),
  ('recent', '{"display_name":"Feather Friends","street_address_1":"50 Elm St","postal_code":"48067","public_email":"ff2@featherfriends.test"}'),
  ('cont', '{"display_name":"Groom Room","street_address_1":"60 Elm St","postal_code":"48067","public_email":"gr@groomroom.test"}'),
  ('starts', '{"display_name":"Scratch Shack","street_address_1":"61 Elm St","postal_code":"48067"}'),
  ('fail', '{"display_name":"Litter Lane","street_address_1":"62 Elm St","postal_code":"48067","public_email":"ll@litterlane.test"}'),
  ('wd', '{"display_name":"Treat Truck","street_address_1":"11 Oak St","postal_code":"48067","public_email":"tt@treattruck.test"}'),
  ('dec', '{"display_name":"Pet Pantry","street_address_1":"12 Oak St","postal_code":"48067","public_email":"pp@petpantry.test"}'),
  ('sup', '{"display_name":"Mutt Market","street_address_1":"13 Oak St","postal_code":"48067","public_email":"mm@muttmarket.test"}'),
  ('supp', '{"display_name":"Fish Finds","street_address_1":"14 Oak St","postal_code":"48067","public_email":"ff@fishfinds.test"}'),
  ('mrg', '{"display_name":"Bird Barn","street_address_1":"15 Oak St","postal_code":"48067","public_email":"bb@birdbarn.test"}'),
  ('mrgt', '{"display_name":"Bird Barn West","street_address_1":"16 Oak St","postal_code":"48067","public_email":"west@birdbarnwest.test"}'),
  ('dest', '{"display_name":"Bone Boutique","street_address_1":"80 Elm St","postal_code":"48067","public_email":"bb@boneboutique.test"}'),
  ('dest2', '{"display_name":"Nail Nook","street_address_1":"90 Elm St","postal_code":"48067","public_email":"nn@nailnook.test"}'),
  ('ddom', '{"display_name":"Cat Cafe","street_address_1":"91 Elm St","postal_code":"48067","website_url":"https://catcafe.test"}'),
  ('bud', '{"display_name":"Collar Corner","street_address_1":"70 Elm St","postal_code":"48067","public_email":"cc@collarcorner.test"}'),
  ('bud2', '{"display_name":"Harness Hut","street_address_1":"71 Elm St","postal_code":"48067","public_email":"hh@harnesshut.test"}')) x(k, j);

select results_eq($$select public_email, website_domain, public_phone_e164 from public.organization_directory_listings
                    where id = (select v from t_ids where k = 'fern')$$,
  $$values ('hello@fernsgrooming.test'::text, 'fernsgrooming.test'::text, '+12483981001'::text)$$,
  'upsert_directory_listing curates a lower-case public_email; domain and E.164 phone are derived');
select throws_ok($$select public.upsert_directory_listing(jsonb_build_object('id', (select v from t_ids where k = 'none'), 'public_email', 'not an email'))$$,
  '23514', null, 'a malformed public_email is refused');

set local role postgres;
select ok((select bool_and(contact_changed_at > now() - interval '1 minute') from public.organization_directory_listings
           where id in (select v from t_ids)), 'new listings record contact_changed_at');
-- Age every listing's contacts except `recent` (the trigger keeps the value
-- on ordinary updates, so bypass it here).
alter table public.organization_directory_listings disable trigger organization_directory_listings_contact_changed;
update public.organization_directory_listings set contact_changed_at = now() - interval '60 days'
where id in (select v from t_ids where k <> 'recent');
alter table public.organization_directory_listings enable trigger organization_directory_listings_contact_changed;
update public.organization_directory_listings set display_name = 'Whisker Walkers' where id = (select v from t_ids where k = 'none');
select ok((select contact_changed_at < now() - interval '59 days' from public.organization_directory_listings
           where id = (select v from t_ids where k = 'none')), 'contact_changed_at ignores non-contact edits');
update public.organization_directory_listings set public_email = 'ss@scratchshack.test' where id = (select v from t_ids where k = 'starts');
update public.organization_directory_listings set website_url = 'https://litterlane.test' where id = (select v from t_ids where k = 'fail');
update public.organization_directory_listings set public_phone = '248-398-1777' where id = (select v from t_ids where k = 'vel0');
select ok((select bool_and(contact_changed_at > now() - interval '1 minute') from public.organization_directory_listings
           where id in (select v from t_ids where k in ('starts', 'fail', 'vel0'))),
  'changing public_email, website_url or public_phone sets contact_changed_at');
alter table public.organization_directory_listings disable trigger organization_directory_listings_contact_changed;
update public.organization_directory_listings set contact_changed_at = now() - interval '60 days'
where id in (select v from t_ids where k in ('starts', 'fail', 'vel0'));
alter table public.organization_directory_listings enable trigger organization_directory_listings_contact_changed;

-------------------------------------------------------------------------------
-- 2. Name and address match
-------------------------------------------------------------------------------
select results_eq($$select (private.cl04b_match(l, n, s, p)->>'result') from public.organization_directory_listings l,
                    (values (1, 'FERNS GROOMING, LLC', '100 North Main Street, Suite 4', '48067-1234'),
                            (2, 'The Fern''s Grooming Inc.', '100 n. main st #2', '48067'),
                            (3, 'Fern''s Grooming', '100 Main St', '48067'),
                            (4, 'Fernwood Grooming', '100 N Main St', '48067'),
                            (5, 'Fern Grooming', '100 N Main St', '48067'),
                            (6, 'Fern''s Grooming', '101 N Main St', '48067'),
                            (7, 'Fern''s Grooming', '100 N Oak St', '48067'),
                            (8, 'Fern''s Grooming', '100 N Main St', '48073')) t(i, n, s, p)
                    where l.id = (select v from t_ids where k = 'fern') order by i$$,
  $$values ('pass'::text), ('pass'), ('pass'), ('fail'), ('fail'), ('fail'), ('fail'), ('fail')$$,
  'suffixes, "the", punctuation, abbreviations and units match; a different name, number, street or postal code fails');
select results_eq($$select (private.cl04b_match(l, 'Pet Palace', '12 Oak Street', '48067')->'verdicts')
                    from public.organization_directory_listings l where l.id = (select v from t_ids where k = 'dec')$$,
  $$values ('{"name":"fail","street":"pass","postal_code":"pass"}'::jsonb)$$,
  'verdicts name the failing field');
select is((select private.cl04b_match(l, 'The Pet & Pantry Co.', '12 Oak St', '48067')->>'result' from public.organization_directory_listings l
           where l.id = (select v from t_ids where k = 'dec')), 'pass', 'a name containing the listing''s name with two shared tokens passes');

-------------------------------------------------------------------------------
-- 3. Email destinations
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'r_' || k, (select request_id from public.submit_organization_claim(v, 'Owner'))
from t_ids where k in ('fern', 'dom', 'fb', 'none', 'race', 'sh1', 'dup', 'inc', 'recent', 'cont', 'fail', 'wd', 'dec',
                       'sup', 'supp', 'mrg', 'dest', 'dest2', 'ddom');

select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_fern'), 'Fern''s Grooming', '100 N Main St', '48067', 'staff_call')$$,
  '22023', null, 'staff calls are not a v1 channel');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_fern'), 'Fern''s Grooming', '', '48067', 'email')$$,
  '22023', null, 'name, street and postal code are required');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_fern'), 'Fern''s Grooming', '100 N Main St', '48067', 'email', 'me@evil.test')$$,
  '22023', 'Enter only the part of the address before the @', 'the claimant cannot supply a full address');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_fern'), 'Fern''s Grooming', '100 N Main St', '48067', 'email', 'x@fernsgrooming.test.evil.test')$$,
  '22023', null, 'a subdomain trick is refused');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_fb'), 'Bark Bakery', '300 S Washington Ave', '48067', 'email', 'owner')$$,
  '22023', 'This business''s website cannot receive a code. Leave the mailbox empty', 'a mailbox on a shared host is refused');

insert into t_ids select 'v_fern', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_fern'), 'Ferns Grooming LLC', '100 North Main Street', '48067', 'email');
set local role postgres;
select results_eq($$select status, destination, destination_kind, pin_hash from private.organization_claim_verifications
                    where id = (select v from t_ids where k = 'v_fern')$$,
  $$values ('ready_to_send'::text, 'hello@fernsgrooming.test'::text, 'listing_email'::text, null::text)$$,
  'with no mailbox the curated public_email is the destination');
set local role authenticated;
select results_eq($$select outcome, state, destination_display, changed from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_fern'), 'x', 'y', 'z', 'email')$$,
  $$values ('send'::text, 'ready_to_send'::text, 'h***@fernsgrooming.test'::text, false)$$,
  'starting again returns the open attempt unchanged, with a masked destination');
select results_eq($$select outcome, destination_display from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_dom'), 'Oak Paws Supply', '200 West 4th Street', '48067', 'email', ' Owner ')$$,
  $$values ('send'::text, 'o***@oakpaws.test'::text)$$, 'a mailbox on the listing''s own website domain is accepted');
set local role postgres;
select is((select destination from private.organization_claim_verifications v join t_ids t on t.v = v.access_request_id where t.k = 'r_dom'),
  'owner@oakpaws.test', 'the domain always comes from the listing');
set local role authenticated;

-------------------------------------------------------------------------------
-- 4. Manual-review triggers (nothing is issued)
-------------------------------------------------------------------------------
-- (Between groups the claimant's earlier starts are aged past the 3-a-day
-- limit, which section 8 tests on its own.)
select results_eq($$select outcome, state, reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_fb'), 'Bark Bakery', '300 S Washington Ave', '48067', 'email')$$,
  $$values ('manual_review'::text, 'manual_required'::text, array['no_usable_destination']::text[])$$,
  'no curated email and no eligible domain routes to manual review');
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select results_eq($$select outcome, reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_none'), 'Whisker Walkers', '400 East 11 Mile Road', '48067', 'email')$$,
  $$values ('manual_review'::text, array['no_usable_destination']::text[])$$, 'a listing with no contacts routes to manual review');
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_recent'), 'Feather Friends', '50 Elm St', '48067', 'email')$$,
  $$values (array['contact_recently_changed']::text[])$$, 'contacts changed within 30 days route to manual review');
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_sh1'), 'Leash Lab', '900 Main St', '48067', 'email')$$,
  $$values (array['shared_destination']::text[])$$, 'a phone shared with another listing routes to manual review');
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_dup'), 'Demo PetBiz A', '10 Elm St', '48067', 'email')$$,
  $$values (array['possible_duplicate']::text[])$$, 'an existing organization with the same name routes to manual review');
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_inc'), 'No Street Pets', '1 Any St', '48067', 'email')$$,
  $$values (array['listing_incomplete']::text[])$$, 'a listing without a street address routes to manual review');
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rb_cont', request_id from public.submit_organization_claim((select v from t_ids where k = 'cont'), 'Manager');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_cont'), 'Groom Room', '60 Elm St', '48067', 'email')$$,
  $$values (array['manual_check']::text[])$$, 'a competing claim routes to manual review, shown only as a manual check');
set local role postgres;
select is((select manual_reasons from private.organization_claim_verifications v join t_ids t on t.v = v.access_request_id where t.k = 'r_cont'),
  array['contested']::text[], 'the stored reason is contested');
set local role authenticated;

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
insert into t_ids select 'r_demo', request_id from public.submit_organization_claim((select v from t_ids where k = 'demo'), 'Owner');
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_demo'), 'Fetch Friends', '20 Elm St', '48067', 'email')$$,
  $$values (array['demo_mismatch']::text[])$$, 'a demo account claiming a live listing routes to manual review');

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000008', true);
insert into t_ids select 'r_new', request_id from public.submit_organization_claim((select v from t_ids where k = 'new'), 'Owner');
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_new'), 'Purr Parlor', '30 Elm St', '48067', 'email')$$,
  $$values (array['new_account']::text[])$$, 'an account under 24 hours old routes to manual review');

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000009', true);
insert into t_ids select 'r_vel0', request_id from public.submit_organization_claim((select v from t_ids where k = 'vel0'), 'Owner');
insert into t_ids select 'r_vel', request_id from public.submit_organization_claim((select v from t_ids where k = 'vel'), 'Owner');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'r_vel0'), 'decline', null, 'Not the owner')$$,
  'an administrator declines an earlier claim');
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000009', true);
select results_eq($$select reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_vel'), 'Hound House', '40 Elm St', '48067', 'email')$$,
  $$values (array['claimant_velocity']::text[])$$, 'a declined claim in 90 days routes to manual review');
set local role postgres;
insert into t_ids select 'v_vel', id from private.organization_claim_verifications where access_request_id = (select v from t_ids where k = 'r_vel');
set local role service_role;
select results_eq($$select outcome, pin from public.issue_claim_pin((select v from t_ids where k = 'v_vel'))$$,
  $$values ('manual_required'::text, null::text)$$, 'no PIN is issued for a manual attempt');
set local role postgres;
select is((select count(*)::integer from private.organization_claim_verifications
           where status = 'manual_required' and (pin_hash is not null or send_count > 0)), 0,
  'manual attempts never hold a PIN or a send');

-- Match failure is terminal for the claim.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select outcome, state, changed from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_fail'), 'Litter Lane', '63 Elm St', '48067', 'email')$$,
  $$values ('match_failed'::text, 'match_failed'::text, true)$$, 'a wrong street number fails the match');
select results_eq($$select outcome, changed from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_fail'), 'Litter Lane', '62 Elm St', '48067', 'email')$$,
  $$values ('match_failed'::text, false)$$, 'after a failed match only an administrator decides');
select results_eq($$select state, reasons, reason_messages, request_status from public.claim_verification_status((select v from t_ids where k = 'r_cont'))$$,
  $$values ('manual_required'::text, array['manual_check']::text[], array['Your claim needs a quick manual check by our team.']::text[], 'pending'::text)$$,
  'the claimant reads plain-language reasons that never mention another claimant');

-------------------------------------------------------------------------------
-- 5. Email happy path
-------------------------------------------------------------------------------
set local role service_role;
insert into t_pins select 'fern', pin from public.issue_claim_pin((select v from t_ids where k = 'v_fern'));
select ok((select pin ~ '^[0-9]{6}$' from t_pins where k = 'fern'), 'the service role receives a 6-digit PIN');
select results_eq($$select state from public.record_claim_pin_delivery((select v from t_ids where k = 'v_fern'), 'fake', 'fake-1', 'accepted')$$,
  $$values ('awaiting_pin'::text)$$, 'delivery is recorded');
set local role postgres;
select ok((select pin_hash like '$2a$10$%' and pin_hash <> (select pin from t_pins where k = 'fern') and status = 'awaiting_pin'
                  and pin_expires_at between now() + interval '29 minutes' and now() + interval '31 minutes'
           from private.organization_claim_verifications where id = (select v from t_ids where k = 'v_fern')),
  'only a bcrypt hash is stored; the PIN expires in 30 minutes');
select throws_ok($$update private.organization_claim_pin_sends set outcome = 'failed'$$, null, null, 'the send log is append-only');
set local role authenticated;
select results_eq($$select state, channel, destination_display, attempts_left, sends_left from public.claim_verification_status((select v from t_ids where k = 'r_fern'))$$,
  $$values ('awaiting_pin'::text, 'email'::text, 'h***@fernsgrooming.test'::text, 5, 2)$$,
  'the claimant sees a masked destination, attempts and sends left');
select throws_ok($$select * from public.confirm_claim_pin((select v from t_ids where k = 'v_fern'), '12345')$$,
  '22023', 'Enter the 6-digit code', 'a malformed code is not counted');
select results_eq($$select state, attempts_left, request_status from public.confirm_claim_pin((select v from t_ids where k = 'v_fern'),
                      case when (select pin from t_pins where k = 'fern') = '000000' then '111111' else '000000' end)$$,
  $$values ('wrong'::text, 4, 'pending'::text)$$, 'a wrong code costs one attempt');
insert into t_ids select 'org_fern', organization_id from public.confirm_claim_pin((select v from t_ids where k = 'v_fern'), (select pin from t_pins where k = 'fern'));
select isnt((select v from t_ids where k = 'org_fern'), null, 'the correct code approves the claim');
set local role postgres;
select results_eq($$select status, reviewed_by, verification_method, reviewed_at is not null from public.organization_access_requests where id = (select v from t_ids where k = 'r_fern')$$,
  $$values ('approved'::text, null::uuid, 'email_pin'::text, true)$$, 'a PIN approval records email_pin with no reviewer');
select ok((select status = 'draft' and created_by = '10000000-0000-0000-0000-000000000001' and public_email = 'hello@fernsgrooming.test'
           from public.organizations where id = (select v from t_ids where k = 'org_fern')),
  'PIN approval creates a draft organization from the listing');
select results_eq($$select role, status from public.organization_memberships where organization_id = (select v from t_ids where k = 'org_fern')$$,
  $$values ('owner'::text, 'active'::text)$$, 'the claimant becomes its owner');
select results_eq($$select listing_status, organization_id from public.organization_directory_listings where id = (select v from t_ids where k = 'fern')$$,
  $$select 'claimed'::text, v from t_ids where k = 'org_fern'$$, 'the listing is claimed');
select results_eq($$select status, pin_hash, verified_at is not null from private.organization_claim_verifications where id = (select v from t_ids where k = 'v_fern')$$,
  $$values ('verified'::text, null::text, true)$$, 'the attempt is verified and the hash is discarded');
select results_eq($$select action, outcome from private.audit_events
                    where target_id = (select v from t_ids where k = 'v_fern') order by id$$,
  $$values ('organization_claim_verification.begin'::text, 'send'::text), ('organization_claim_verification.send', 'accepted'),
           ('organization_claim_verification.confirm', 'wrong'), ('organization_claim_verification.confirm', 'verified')$$,
  'begin, send and each confirm are audited');
select ok((select actor_id = '10000000-0000-0000-0000-000000000001' and context->>'decided_by' = 'pin'
                  and context->>'verification_method' = 'email_pin' and context->>'verification_id' = (select v from t_ids where k = 'v_fern')::text
           from private.audit_events where action = 'organization_claim.approve' and target_id = (select v from t_ids where k = 'fern')),
  'the approval audit names the claimant and the PIN');
select ok(not exists (select 1 from private.audit_events a
                      where (a.target_id = (select v from t_ids where k = 'v_fern') or a.target_id = (select v from t_ids where k = 'fern'))
                        and (a.context::text like '%' || (select pin from t_pins where k = 'fern') || '%' or a.context::text like '%$2a$%')),
  'no PIN or hash reaches the audit log');
set local role authenticated;
select results_eq($$select state, request_status, organization_id from public.confirm_claim_pin((select v from t_ids where k = 'v_fern'), (select pin from t_pins where k = 'fern'))$$,
  $$select 'verified'::text, 'approved'::text, v from t_ids where k = 'org_fern'$$, 'confirming again changes nothing');

-------------------------------------------------------------------------------
-- 6. Shelters and rescues: an administrator confirms after the PIN
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'r_shelter', request_id from public.submit_organization_claim((select v from t_ids where k = 'shelter'), 'Director');
select results_eq($$select outcome, state, reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_shelter'), 'Royal Oak Animal Haven', '500 Catalpa Drive', '48073', 'email')$$,
  $$values ('send'::text, 'ready_to_send'::text, array['organization_type']::text[])$$,
  'a shelter still gets a code, with notice that an administrator confirms');
set local role postgres;
insert into t_ids select 'v_shelter', id from private.organization_claim_verifications where access_request_id = (select v from t_ids where k = 'r_shelter');
set local role service_role;
insert into t_pins select 'shelter', pin from public.issue_claim_pin((select v from t_ids where k = 'v_shelter'));
set local role authenticated;
select results_eq($$select state, request_status, organization_id from public.confirm_claim_pin((select v from t_ids where k = 'v_shelter'), (select pin from t_pins where k = 'shelter'))$$,
  $$values ('verified'::text, 'pending'::text, null::uuid)$$, 'a correct PIN verifies a shelter claim but leaves it pending');
select results_eq($$select state, reasons from public.claim_verification_status((select v from t_ids where k = 'r_shelter'))$$,
  $$values ('verified'::text, array['organization_type']::text[])$$, 'the claimant sees that an administrator confirms');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select results_eq($$select queue, verification_status, manual_reasons from public.claim_review_queue() where request_id = (select v from t_ids where k = 'r_shelter')$$,
  $$values ('pending'::text, 'verified'::text, array['organization_type']::text[])$$, 'the administrator queue shows the verified shelter claim');
select results_eq($$select status, channel, destination, jsonb_array_length(sends) from public.claim_verifications_for_review((select v from t_ids where k = 'r_shelter'))$$,
  $$values ('verified'::text, 'email'::text, 'adopt@oakhaven.test'::text, 0)$$, 'the administrator reads the PIN result as evidence');
select results_eq($$select status from public.review_organization_claim((select v from t_ids where k = 'r_shelter'), 'approve', 'email_pin', 'PIN verified; director confirmed')$$,
  $$values ('approved'::text)$$, 'the administrator approves the shelter claim');
set local role postgres;
select results_eq($$select reviewed_by, verification_method from public.organization_access_requests where id = (select v from t_ids where k = 'r_shelter')$$,
  $$values ('10000000-0000-0000-0000-000000000005'::uuid, 'email_pin'::text)$$, 'the shelter approval names its administrator');
set local role authenticated;
select results_eq($$select queue from public.claim_review_queue() where request_id = (select v from t_ids where k = 'r_fern')$$,
  $$values ('pin_approved'::text)$$, 'PIN approvals stay in the queue for after-the-fact review');

-------------------------------------------------------------------------------
-- 7. Wrong PINs, resend, expiry and lockout
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'r_lock', request_id from public.submit_organization_claim((select v from t_ids where k = 'lock'), 'Owner');
insert into t_ids select 'v_lock1', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_lock'), 'Tail Trimmers', '600 Woodward Avenue', '48073', 'email');
set local role service_role;
insert into t_pins select 'lock1', pin from public.issue_claim_pin((select v from t_ids where k = 'v_lock1'));
set local role authenticated;
select throws_ok($$select * from public.request_claim_pin_resend((select v from t_ids where k = 'v_lock1'))$$,
  '23514', 'Wait a minute before asking for another code', 'a resend waits 60 seconds');
select results_eq($$select state, attempts_left from public.confirm_claim_pin((select v from t_ids where k = 'v_lock1'), '000000')$$,
  $$select case when pin = '000000' then 'verified' else 'wrong' end, 4 from t_pins where k = 'lock1'$$, 'first wrong code');
set local role postgres;
update private.organization_claim_verifications set last_sent_at = now() - interval '61 seconds' where id = (select v from t_ids where k = 'v_lock1');
set local role authenticated;
select results_eq($$select state, sends_left from public.request_claim_pin_resend((select v from t_ids where k = 'v_lock1'))$$,
  $$values ('awaiting_pin'::text, 2)$$, 'after 60 seconds the claimant may ask for another code');
set local role service_role;
insert into t_pins select 'lock2', pin from public.issue_claim_pin((select v from t_ids where k = 'v_lock1'));
set local role authenticated;
select results_eq($$select state, attempts_left from public.confirm_claim_pin((select v from t_ids where k = 'v_lock1'), (select pin from t_pins where k = 'lock1'))$$,
  $$select case when (select pin from t_pins where k = 'lock1') = (select pin from t_pins where k = 'lock2') then 'verified' else 'wrong' end, 3$$,
  'a resend invalidates the earlier PIN');
set local role postgres;
update private.organization_claim_verifications set last_sent_at = now() - interval '61 seconds' where id = (select v from t_ids where k = 'v_lock1');
set local role service_role;
select results_eq($$select outcome from public.issue_claim_pin((select v from t_ids where k = 'v_lock1'))$$, $$values ('send'::text)$$, 'the third send');
set local role postgres;
update private.organization_claim_verifications set last_sent_at = now() - interval '61 seconds' where id = (select v from t_ids where k = 'v_lock1');
set local role authenticated;
select throws_ok($$select * from public.request_claim_pin_resend((select v from t_ids where k = 'v_lock1'))$$,
  '23514', 'No more codes can be sent for this attempt', 'at most three sends per attempt');
set local role postgres;
update private.organization_claim_verifications set pin_expires_at = now() - interval '1 second' where id = (select v from t_ids where k = 'v_lock1');
set local role authenticated;
select results_eq($$select state, attempts_left from public.confirm_claim_pin((select v from t_ids where k = 'v_lock1'), '123456')$$,
  $$values ('expired'::text, 3)$$, 'an expired code is not checked and costs no attempt');
insert into t_ids select 'v_lock2', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_lock'), 'Tail Trimmers', '600 Woodward Ave', '48073', 'email');
select isnt((select v from t_ids where k = 'v_lock2'), (select v from t_ids where k = 'v_lock1'), 'after expiry the claimant starts a new attempt');
set local role service_role;
insert into t_pins select 'lock3', pin from public.issue_claim_pin((select v from t_ids where k = 'v_lock2'));
set local role authenticated;
select results_eq($$select state, attempts_left from public.confirm_claim_pin((select v from t_ids where k = 'v_lock2'),
                      case when (select pin from t_pins where k = 'lock3') = '999999' then '999998' else '999999' end)$$,
  $$values ('wrong'::text, 2)$$, 'wrong entries count across the claim''s attempts');
select results_eq($$select state from public.confirm_claim_pin((select v from t_ids where k = 'v_lock2'),
                      case when (select pin from t_pins where k = 'lock3') = '999999' then '999998' else '999999' end)$$,
  $$values ('wrong'::text)$$, 'fourth wrong entry');
select results_eq($$select state, attempts_left from public.confirm_claim_pin((select v from t_ids where k = 'v_lock2'),
                      case when (select pin from t_pins where k = 'lock3') = '999999' then '999998' else '999999' end)$$,
  $$values ('locked'::text, 0)$$, 'the fifth wrong entry locks the claim');
select results_eq($$select state, request_status from public.confirm_claim_pin((select v from t_ids where k = 'v_lock2'), (select pin from t_pins where k = 'lock3'))$$,
  $$values ('locked'::text, 'pending'::text)$$, 'the correct PIN after a lock is rejected');
select results_eq($$select outcome, state, changed from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_lock'), 'Tail Trimmers', '600 Woodward Ave', '48073', 'email')$$,
  $$values ('manual_review'::text, 'locked'::text, false)$$, 'a locked claim waits for an administrator');

-------------------------------------------------------------------------------
-- 8. Rate limits
-------------------------------------------------------------------------------
set local role postgres;
insert into private.organization_claim_pin_sends(verification_id, destination, channel, provider, outcome, sent_at)
select (select v from t_ids where k = 'v_lock1'), d, 'email', 'fake', 'accepted', now() - o
from (values ('bb@boneboutique.test', interval '1 hour'), ('bb@boneboutique.test', interval '2 hours'),
             ('bb@boneboutique.test', interval '3 hours'),
             ('nn@nailnook.test', interval '2 days'), ('nn@nailnook.test', interval '3 days'), ('nn@nailnook.test', interval '4 days'),
             ('nn@nailnook.test', interval '5 days'), ('nn@nailnook.test', interval '6 days'), ('nn@nailnook.test', interval '7 days'),
             ('a@catcafe.test', interval '1 hour'), ('b@catcafe.test', interval '2 hours'), ('c@catcafe.test', interval '3 hours')) x(d, o);
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_dest'), 'Bone Boutique', '80 Elm St', '48067', 'email')$$,
  '23514', 'Too many codes went to this business today. Try again later', 'three sends a day to one address');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_dest2'), 'Nail Nook', '90 Elm St', '48067', 'email')$$,
  '23514', 'Too many codes went to this business recently. Try again later', 'six sends in 30 days to one address');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_ddom'), 'Cat Cafe', '91 Elm St', '48067', 'email', 'owner')$$,
  '23514', 'Too many codes went to this business today. Try again later', 'website-domain mailboxes share one limit per domain');

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000003', true);
insert into t_ids select 'r_starts', request_id from public.submit_organization_claim((select v from t_ids where k = 'starts'), 'Owner');
set local role postgres;
update public.organization_directory_listings set public_email = null where id = (select v from t_ids where k = 'starts');
set local role authenticated;
insert into t_ids select 's1', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_starts'), 'Scratch Shack', '61 Elm St', '48067', 'email');
insert into t_ids select 's2', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_starts'), 'Scratch Shack', '61 Elm St', '48067', 'email');
insert into t_ids select 's3', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_starts'), 'Scratch Shack', '61 Elm St', '48067', 'email');
select is((select count(distinct v)::integer from t_ids where k in ('s1', 's2', 's3')), 3, 'a manual attempt may be started again');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_starts'), 'Scratch Shack', '61 Elm St', '48067', 'email')$$,
  '23514', 'Too many verification attempts today. Try again later', 'three starts a day per claimant');

select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000004', true);
insert into t_ids select 'r_race4', request_id from public.submit_organization_claim((select v from t_ids where k = 'chg'), 'Owner');
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
insert into t_ids select 'v_rate', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_race4'), 'Kibble Corner', '800 Rochester Rd', '48073', 'email');
set local role service_role;
select results_eq($$select outcome from public.issue_claim_pin((select v from t_ids where k = 'v_rate'))$$, $$values ('send'::text)$$, 'a code is out');
set local role postgres;
insert into private.audit_events(actor_id, action, target_type, outcome, created_at)
select '30000000-0000-0000-0000-000000000004', 'organization_claim_verification.confirm', 'organization_claim_verification', 'wrong',
       now() - interval '10 minutes' from generate_series(1, 10);
set local role authenticated;
select throws_ok($$select * from public.confirm_claim_pin((select v from t_ids where k = 'v_rate'), '000000')$$,
  '23514', 'Too many wrong codes. Try again later', 'ten wrong codes an hour per claimant');

-------------------------------------------------------------------------------
-- 9. † triggers after the PIN is issued
-------------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'v_race', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_race'), 'Paw Spa', '700 Crooks Rd', '48073', 'email');
set local role service_role;
insert into t_pins select 'race', pin from public.issue_claim_pin((select v from t_ids where k = 'v_race'));
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rb_race', request_id from public.submit_organization_claim((select v from t_ids where k = 'race'), 'Manager');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select results_eq($$select state, request_status, organization_id from public.confirm_claim_pin((select v from t_ids where k = 'v_race'), (select pin from t_pins where k = 'race'))$$,
  $$values ('verified'::text, 'pending'::text, null::uuid)$$, 'a competing claim filed after the PIN leaves the claim for an administrator');
set local role postgres;
select is((select manual_reasons from private.organization_claim_verifications where id = (select v from t_ids where k = 'v_race')),
  array['contested']::text[], 'the verified attempt records why it was not approved');

-- A contact change after issue cancels the open attempt.
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select public.upsert_directory_listing(jsonb_build_object('id', (select v from t_ids where k = 'chg'), 'public_email', 'new@kibblecorner.test'))$$,
  'an administrator changes the listing''s email');
set local role postgres;
select results_eq($$select status, close_reason, pin_hash from private.organization_claim_verifications where id = (select v from t_ids where k = 'v_rate')$$,
  $$values ('cancelled'::text, 'listing_contact_changed'::text, null::text)$$, 'the open attempt is cancelled');
set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000004', true);
select results_eq($$select state from public.confirm_claim_pin((select v from t_ids where k = 'v_rate'), '123456')$$,
  $$values ('cancelled'::text)$$, 'a cancelled attempt accepts no code');
select results_eq($$select outcome, reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_race4'), 'Kibble Corner', '800 Rochester Rd', '48073', 'email')$$,
  $$values ('manual_review'::text, array['contact_recently_changed']::text[])$$, 'a new attempt then needs manual review');

-------------------------------------------------------------------------------
-- 10. Cancellation when the claim or listing changes
-------------------------------------------------------------------------------
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into t_ids select 'v_' || q.k, (select verification_id from public.begin_claim_verification(t.v, q.d, q.s, '48067', 'email') where q.k <> '')
from (values ('r_wd', 'Treat Truck', '11 Oak St'), ('r_dec', 'Pet Pantry', '12 Oak St'), ('r_sup', 'Mutt Market', '13 Oak St')) q(k, d, s)
join t_ids t on t.k = q.k;
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
insert into t_ids select 'v_' || q.k, (select verification_id from public.begin_claim_verification(t.v, q.d, q.s, '48067', 'email') where q.k <> '')
from (values ('r_supp', 'Fish Finds', '14 Oak St'), ('r_mrg', 'Bird Barn', '15 Oak St')) q(k, d, s)
join t_ids t on t.k = q.k;
select lives_ok($$select * from public.withdraw_organization_claim((select v from t_ids where k = 'r_wd'))$$, 'the claimant withdraws');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into t_ids select 'rb_sup', request_id from public.submit_organization_claim((select v from t_ids where k = 'sup'), 'Owner');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', true);
select lives_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'r_dec'), 'decline', null, 'Could not verify')$$, 'an administrator declines');
select lives_ok($$select * from public.review_organization_claim((select v from t_ids where k = 'rb_sup'), 'approve', 'document_review')$$, 'an administrator approves a competing claim');
select lives_ok($$select * from public.set_directory_listing_status((select v from t_ids where k = 'supp'), 'suppressed', 'Closed')$$, 'an administrator suppresses a listing');
select lives_ok($$select * from public.set_directory_listing_status((select v from t_ids where k = 'mrg'), 'merged', 'Duplicate', (select v from t_ids where k = 'mrgt'))$$, 'an administrator merges a listing');
set local role postgres;
select results_eq($$select t.k, v.status, v.close_reason from private.organization_claim_verifications v join t_ids t on t.v = v.id
                    where t.k in ('v_r_wd', 'v_r_dec', 'v_r_sup', 'v_r_supp', 'v_r_mrg') order by t.k$$,
  $$values ('v_r_dec'::text, 'cancelled'::text, 'claim_declined'::text), ('v_r_mrg', 'cancelled', 'claim_declined'),
           ('v_r_sup', 'cancelled', 'claim_superseded'), ('v_r_supp', 'cancelled', 'claim_declined'),
           ('v_r_wd', 'cancelled', 'claim_withdrawn')$$,
  'withdraw, decline, supersede, suppress and merge cancel open attempts');
select ok((select count(*) = 5 from private.audit_events where action = 'organization_claim_verification.cancel'
           and target_id in (select v from t_ids where k in ('v_r_wd', 'v_r_dec', 'v_r_sup', 'v_r_supp', 'v_r_mrg'))),
  'each cancellation is audited');

-------------------------------------------------------------------------------
-- 11. Access
-------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select throws_ok($$select * from public.claim_verification_status((select v from t_ids where k = 'r_race'))$$, '42501', null,
  'a claimant cannot read another person''s verification');
select throws_ok($$select * from public.confirm_claim_pin((select v from t_ids where k = 'v_lock2'), '123456')$$, '42501', null,
  'a claimant cannot confirm another person''s verification');
select throws_ok($$select * from public.request_claim_pin_resend((select v from t_ids where k = 'v_lock2'))$$, '42501', null,
  'a claimant cannot resend another person''s code');
select throws_ok($$select * from public.begin_claim_verification((select v from t_ids where k = 'r_dom'), 'Oak Paws Supply', '200 W 4th St', '48067', 'email')$$,
  '42501', null, 'a claimant cannot start a verification on another person''s claim');
select throws_ok($$select * from public.issue_claim_pin((select v from t_ids where k = 'v_lock2'))$$, '42501', null,
  'a signed-in user cannot issue a PIN');
select throws_ok($$select * from public.record_claim_pin_delivery((select v from t_ids where k = 'v_lock2'), 'fake', null, 'accepted')$$, '42501', null,
  'a signed-in user cannot record delivery');
select throws_ok($$select * from public.record_provider_check((select v from t_ids where k = 'v_lock2'), '10000000-0000-0000-0000-000000000002', true)$$, '42501', null,
  'a signed-in user cannot record a provider check');
select throws_ok($$select * from public.claim_review_queue()$$, '42501', 'Platform administrators only', 'non-administrators cannot read the queue');
select throws_ok($$select * from public.claim_verifications_for_review((select v from t_ids where k = 'r_race'))$$, '42501', 'Platform administrators only',
  'non-administrators cannot read verification history');
set local role service_role;
select throws_ok($$select * from public.record_provider_check((select v from t_ids where k = 'v_lock2'), '30000000-0000-0000-0000-000000000002', true)$$,
  '22023', 'This verification does not use provider codes', 'provider checks apply only to provider-mode codes');

-------------------------------------------------------------------------------
-- 12. Daily email budget (last: the send log cannot be cleaned up)
-------------------------------------------------------------------------------
set local role postgres;
update private.organization_claim_verifications set created_at = created_at - interval '2 days';
set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-0000-0000-000000000005', true);
insert into t_ids select 'r_' || k, (select request_id from public.submit_organization_claim(v, 'Owner')) from t_ids where k in ('bud', 'bud2');
insert into t_ids select 'v_bud2', verification_id from public.begin_claim_verification(
  (select v from t_ids where k = 'r_bud2'), 'Harness Hut', '71 Elm St', '48067', 'email');
set local role postgres;
insert into private.organization_claim_pin_sends(verification_id, destination, channel, provider, outcome)
select (select v from t_ids where k = 'v_lock1'), 'filler' || i || '@budget.test', 'email', 'fake', 'accepted'
from generate_series(1, private.cl04b_email_budget_left()) i;
select is(private.cl04b_email_budget_left(), 0, 'the daily PIN email budget is used up');
set local role authenticated;
select results_eq($$select outcome, reasons from public.begin_claim_verification(
                      (select v from t_ids where k = 'r_bud'), 'Collar Corner', '70 Elm St', '48067', 'email')$$,
  $$values ('manual_review'::text, array['send_budget_exhausted']::text[])$$, 'over budget, a new attempt routes to manual review');
set local role service_role;
select results_eq($$select outcome, pin from public.issue_claim_pin((select v from t_ids where k = 'v_bud2'))$$,
  $$values ('manual_review'::text, null::text)$$, 'over budget, an open attempt is not sent');
set local role postgres;
select results_eq($$select v.status, v.manual_reasons, s.outcome from private.organization_claim_verifications v
                    join private.organization_claim_pin_sends s on s.verification_id = v.id where v.id = (select v from t_ids where k = 'v_bud2')$$,
  $$values ('manual_required'::text, array['send_budget_exhausted']::text[], 'blocked_budget'::text)$$,
  'the blocked send is logged and the attempt goes to manual review');

select * from finish();
rollback;

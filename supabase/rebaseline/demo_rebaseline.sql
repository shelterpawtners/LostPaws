-- Demo rebaseline (#253, #325). PREPARED, NOT RUN. Running it on any hosted
-- project needs a separate founder approval of the exact inventory it prints.
--
-- What it does, in one transaction:
--   * removes demo and test businesses, offers, claims, redemptions and pets,
--     and the records that hang off them (structured offer rows, catalog,
--     economic demo rows, photos' database rows);
--   * keeps every login: auth.users and public.profiles are never touched, and
--     the script aborts if their counts change;
--   * writes the list of storage files to remove (private.rebaseline_storage_paths),
--     which remove-storage.mjs then deletes through the Storage API.
--
-- Modes (set below):
--   inventory  read-only: prints what would be removed, changes nothing;
--   apply      removes exactly what the approved inventory listed, and aborts if
--              any count differs from rebaseline.expected_counts.
--
-- Run with psql as the database owner, from the repository root:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/rebaseline/demo_rebaseline.sql
-- Never run it against production without the founder's approval of the plan
-- in supabase/rebaseline/README.md.

\set ON_ERROR_STOP on
begin;

-- Needs the R2 schema (DB-1 B pet tables and DB-1 A builder): run after R2.
do $pre$
begin
  if to_regclass('public.pet_death_records') is null or to_regprocedure('public.create_structured_offer(uuid,text,jsonb,uuid)') is null then
    raise exception 'Run the demo rebaseline only after the R2 release (DB-1 A and DB-1 B) is applied';
  end if;
end
$pre$;

-------------------------------------------------------------------------------
-- 0. Settings: the ONE place to change scope (see README, "What counts as demo")
-------------------------------------------------------------------------------
-- 'inventory' or 'apply'
select set_config('rebaseline.mode', 'inventory', true);
-- In apply mode: paste the "expected_counts" JSON printed by the approved inventory.
select set_config('rebaseline.expected_counts', '', true);
-- Name patterns of test records created by hosted QA and smoke tests (ILIKE).
select set_config('rebaseline.test_name_patterns',
  'Hosted QA %|QA golden-path%|R1 Smoke%|Playwright%|E2E %', true);
-- Optional explicit ids the founder adds after reviewing the inventory (comma separated).
select set_config('rebaseline.extra_organization_ids', '', true);
select set_config('rebaseline.extra_offer_ids', '', true);
select set_config('rebaseline.extra_pet_ids', '', true);

create temp table rb_patterns on commit drop as
  select btrim(p) as pattern
  from unnest(string_to_array(current_setting('rebaseline.test_name_patterns'), '|')) p
  where btrim(p) <> '';
create temp table rb_extra(kind text, id uuid) on commit drop;
insert into rb_extra
  select 'organization', btrim(x)::uuid from unnest(string_to_array(current_setting('rebaseline.extra_organization_ids'), ',')) x where btrim(x) <> ''
  union all
  select 'offer', btrim(x)::uuid from unnest(string_to_array(current_setting('rebaseline.extra_offer_ids'), ',')) x where btrim(x) <> ''
  union all
  select 'pet', btrim(x)::uuid from unnest(string_to_array(current_setting('rebaseline.extra_pet_ids'), ',')) x where btrim(x) <> '';

-------------------------------------------------------------------------------
-- 1. Target sets (read-only)
-------------------------------------------------------------------------------
create temp table rb_org(id uuid primary key, reason text) on commit drop;
insert into rb_org
  select o.id, case when o.is_demo then 'demo flag' when e.id is not null then 'listed by founder' else 'test name' end
  from public.organizations o
  left join rb_extra e on e.kind = 'organization' and e.id = o.id
  where o.is_demo or e.id is not null
     or exists (select 1 from rb_patterns p where o.public_name ilike p.pattern);

create temp table rb_offer(id uuid primary key, reason text) on commit drop;
insert into rb_offer
  select o.id, case when o.organization_id in (select id from rb_org) then 'business removed'
                    when o.is_demo then 'demo flag' when e.id is not null then 'listed by founder' else 'test name' end
  from public.offers o
  left join rb_extra e on e.kind = 'offer' and e.id = o.id
  where o.is_demo or e.id is not null or o.organization_id in (select id from rb_org)
     or exists (select 1 from rb_patterns p where o.title ilike p.pattern);

create temp table rb_pet(id uuid primary key, reason text) on commit drop;
insert into rb_pet
  select p.id, case when p.is_demo then 'demo flag' when e.id is not null then 'listed by founder' else 'test name' end
  from public.pets p
  left join rb_extra e on e.kind = 'pet' and e.id = p.id
  where p.is_demo or e.id is not null
     or exists (select 1 from rb_patterns x where p.name ilike x.pattern);

create temp table rb_claim(id uuid primary key) on commit drop;
insert into rb_claim
  select c.id from public.offer_claims c
  where c.is_demo or c.offer_id in (select id from rb_offer) or c.pet_id in (select id from rb_pet);

create temp table rb_redemption(id uuid primary key) on commit drop;
insert into rb_redemption
  select r.id from public.redemptions r
  where r.is_demo or r.claim_id in (select id from rb_claim) or r.offer_id in (select id from rb_offer)
     or r.pet_id in (select id from rb_pet) or r.partner_organization_id in (select id from rb_org);
-- A claim whose redemption goes must go too (redemptions reference claims).
insert into rb_claim select r.claim_id from public.redemptions r
  where r.id in (select id from rb_redemption) and r.claim_id is not null on conflict do nothing;

-- Economic demo rows (no real money moves in the MVP; all are accrual records).
create temp table rb_commitment(id uuid primary key) on commit drop;
insert into rb_commitment select c.id from public.partner_contribution_commitments c
  where c.is_demo or c.partner_organization_id in (select id from rb_org)
     or c.designated_recipient_organization_id in (select id from rb_org);
create temp table rb_evidence(id uuid primary key) on commit drop;
insert into rb_evidence select e.id from public.partner_contribution_settlement_evidence e
  where e.is_demo or e.commitment_id in (select id from rb_commitment)
     or e.partner_organization_id in (select id from rb_org) or e.recipient_organization_id in (select id from rb_org);
create temp table rb_recipient(id uuid primary key) on commit drop;
insert into rb_recipient select r.id from public.donation_recipients r
  where r.is_demo or r.organization_id in (select id from rb_org);
create temp table rb_intent(id uuid primary key) on commit drop;
insert into rb_intent select i.id from public.donation_intents i
  where i.is_demo or i.redemption_id in (select id from rb_redemption)
     or i.partner_organization_id in (select id from rb_org) or i.designated_recipient_organization_id in (select id from rb_org)
     or i.recipient_id in (select id from rb_recipient) or i.commitment_id in (select id from rb_commitment);
create temp table rb_transaction(id uuid primary key) on commit drop;
insert into rb_transaction select t.id from public.donation_transactions t where t.is_demo
  or exists (select 1 from public.donation_allocations a where a.donation_transaction_id = t.id and a.recipient_id in (select id from rb_recipient));
create temp table rb_economic(id uuid primary key) on commit drop;
insert into rb_economic select e.id from public.economic_events e
  where e.is_demo
     or (e.source_type = 'redemption' and e.source_id in (select id from rb_redemption))
     or e.id in (select i.economic_event_id from public.donation_intents i where i.id in (select id from rb_intent));
-- Reversals of removed events go with them.
with recursive rev as (
  select e.id from public.economic_events e where e.reverses_event_id in (select id from rb_economic)
  union
  select e.id from public.economic_events e join rev on e.reverses_event_id = rev.id)
insert into rb_economic select id from rev on conflict do nothing;

-- Storage files to remove (deleted afterwards through the Storage API).
create temp table rb_storage(bucket_id text, name text, reason text, primary key (bucket_id, name)) on commit drop;
insert into rb_storage
  select o.bucket_id, o.name, 'pet photo' from storage.objects o
  where o.bucket_id = 'pet-photos' and (storage.foldername(o.name))[2] in (select id::text from rb_pet)
  union
  select o.bucket_id, o.name, 'pet photo row' from storage.objects o
  join public.pet_media m on m.storage_bucket = o.bucket_id and m.storage_path = o.name
  where m.pet_id in (select id from rb_pet) or m.claim_id in (select id from rb_claim)
  union
  select o.bucket_id, o.name, 'deal moment' from storage.objects o
  where o.bucket_id = 'deal-moments' and (storage.foldername(o.name))[2] in (select id::text from rb_claim)
  union
  select o.bucket_id, o.name, 'business asset' from storage.objects o
  where o.bucket_id in ('organization-assets', 'event-offer-media') and (storage.foldername(o.name))[1] in (select id::text from rb_org)
  union
  select o.bucket_id, o.name, 'offer image' from storage.objects o
  where o.bucket_id = 'event-offer-media' and (storage.foldername(o.name))[2] in (select id::text from rb_offer)
  union
  select o.bucket_id, o.name, 'adoption evidence' from storage.objects o
  join public.adoption_evidence_reviews r on o.bucket_id = 'adoption-evidence' and o.name = r.evidence_path
  where r.pet_id in (select id from rb_pet);

-------------------------------------------------------------------------------
-- 2. Inventory report (both modes)
-------------------------------------------------------------------------------
create temp table rb_counts on commit drop as
select jsonb_build_object(
  'organizations', (select count(*) from rb_org),
  'offers', (select count(*) from rb_offer),
  'pets', (select count(*) from rb_pet),
  'claims', (select count(*) from rb_claim),
  'redemptions', (select count(*) from rb_redemption),
  'economic_events', (select count(*) from rb_economic),
  'donation_intents', (select count(*) from rb_intent),
  'storage_files', (select count(*) from rb_storage)) as expected_counts,
  (select count(*) from auth.users) as users_before,
  (select count(*) from public.profiles) as profiles_before;

select 'expected_counts' as item, expected_counts::text as value from rb_counts
union all select 'logins kept (auth.users)', users_before::text from rb_counts
union all select 'profiles kept', profiles_before::text from rb_counts;

select 'business' as kind, o.public_name as name, r.reason, o.id::text as id
  from rb_org r join public.organizations o on o.id = r.id
union all
select 'offer', f.title, r.reason, f.id::text from rb_offer r join public.offers f on f.id = r.id
union all
select 'pet', p.name, r.reason, p.id::text from rb_pet r join public.pets p on p.id = r.id
order by 1, 2;

-- Kept for review: businesses, offers and pets that are NOT removed (#355 PARKED).
select 'kept business' as kind, o.public_name as name, o.id::text as id from public.organizations o
  where o.id not in (select id from rb_org)
union all
select 'kept offer', f.title, f.id::text from public.offers f where f.id not in (select id from rb_offer)
union all
select 'kept pet', p.name, p.id::text from public.pets p where p.id not in (select id from rb_pet)
order by 1, 2;

-- The storage files that will be removed after an apply run.
select bucket_id, name, reason from rb_storage order by 1, 2;

-------------------------------------------------------------------------------
-- 3. Apply (only in apply mode, and only if the counts match the approval)
-------------------------------------------------------------------------------
do $apply$
declare
  v_mode text := current_setting('rebaseline.mode');
  v_expected text := current_setting('rebaseline.expected_counts');
  v_counts jsonb := (select expected_counts from rb_counts);
  v_users bigint := (select users_before from rb_counts);
  v_profiles bigint := (select profiles_before from rb_counts);
  v_tables text[] := array[
    'public.redemption_events','public.redemptions','public.donation_intents','public.donation_allocations',
    'public.donation_transactions','public.donation_recipients','public.economic_event_lines','public.economic_events',
    'public.partner_contribution_evidence_reviews','public.partner_contribution_settlement_evidence',
    'public.partner_contribution_commitments','public.pet_media','public.offer_claim_evidence_snapshots',
    'public.offer_claims','public.offer_version_benefits','public.offer_version_benefit_policies',
    'public.offer_version_scope_group_confirmations','public.offer_version_scope_items','public.offer_version_scopes',
    'public.offer_market_sides','public.offer_versions','public.offer_locations','public.offer_eligibility_rules',
    'public.offers','public.catalog_item_revisions','public.catalog_items','public.catalog_item_group_revisions',
    'public.catalog_item_groups','public.organization_market_side_events','public.organization_market_sides',
    'public.pet_guardian_events','public.pet_adoption_record_sources','public.pet_adoption_records',
    'public.adoption_evidence_reviews','public.pet_death_records','public.pet_compassionate_transitions',
    'public.guardianship_invitations','public.guardianships','public.pet_lifecycle_events','public.pet_identifiers',
    'public.adoption_verification_requests','public.pets','public.organization_partner_profiles',
    'public.organization_onboarding_drafts','public.organizations','public.support_tickets'];
  v_t text;
begin
  if v_mode = 'inventory' then
    raise notice 'Inventory only: nothing was changed.';
    return;
  end if;
  if v_mode <> 'apply' then
    raise exception 'rebaseline.mode must be inventory or apply';
  end if;
  if v_expected = '' or v_expected::jsonb <> v_counts then
    raise exception 'Counts differ from the approved inventory. Approved: %, now: %', v_expected, v_counts;
  end if;

  -- Append-only and guard triggers would refuse these deletes; foreign keys
  -- (internal triggers) stay on. Every trigger is re-enabled before commit.
  foreach v_t in array v_tables loop
    execute format('alter table %s disable trigger user', v_t);
  end loop;

  -- Economic demo rows and redemptions
  delete from public.redemption_events where redemption_id in (select id from rb_redemption);
  delete from public.donation_intents where id in (select id from rb_intent);
  delete from public.redemptions where id in (select id from rb_redemption);
  delete from public.donation_allocations where donation_transaction_id in (select id from rb_transaction)
                                             or recipient_id in (select id from rb_recipient);
  delete from public.donation_transactions where id in (select id from rb_transaction);
  delete from public.donation_recipients where id in (select id from rb_recipient);
  delete from public.economic_event_lines where economic_event_id in (select id from rb_economic);
  -- Reversals first (they reference the events they reverse).
  delete from public.economic_events where id in (select id from rb_economic) and reverses_event_id is not null;
  delete from public.economic_events where id in (select id from rb_economic);
  delete from public.partner_contribution_evidence_reviews where evidence_id in (select id from rb_evidence);
  delete from public.partner_contribution_settlement_evidence where id in (select id from rb_evidence);
  delete from public.partner_contribution_commitments where id in (select id from rb_commitment);

  -- Claims (Deal Moment photo rows and claim evidence first)
  delete from public.pet_media where claim_id in (select id from rb_claim);
  delete from public.offer_claim_evidence_snapshots where claim_id in (select id from rb_claim);
  delete from public.offer_claims where id in (select id from rb_claim);
  delete from private.secure_tokens where target_type = 'offer_claim' and target_id in (select id from rb_claim);

  -- Offers (structured rows are restrict-linked, so they go first)
  delete from public.offer_version_benefits where offer_version_id in (select v.id from public.offer_versions v where v.offer_id in (select id from rb_offer));
  delete from public.offer_version_benefit_policies where offer_id in (select id from rb_offer);
  delete from public.offer_version_scope_group_confirmations where offer_version_id in (select v.id from public.offer_versions v where v.offer_id in (select id from rb_offer));
  delete from public.offer_version_scope_items where offer_version_id in (select v.id from public.offer_versions v where v.offer_id in (select id from rb_offer));
  delete from public.offer_version_scopes where offer_id in (select id from rb_offer);
  delete from public.offer_market_sides where offer_id in (select id from rb_offer);
  update public.offers set current_version_id = null where id in (select id from rb_offer);
  delete from public.offers where id in (select id from rb_offer);

  -- Catalog and sides of removed businesses
  delete from public.catalog_item_revisions where organization_id in (select id from rb_org);
  delete from public.catalog_items where organization_id in (select id from rb_org);
  delete from public.catalog_item_group_revisions where organization_id in (select id from rb_org);
  delete from public.catalog_item_groups where organization_id in (select id from rb_org);
  delete from public.organization_market_side_events where organization_id in (select id from rb_org);
  delete from public.organization_market_sides where organization_id in (select id from rb_org);

  -- Pets (guardianships, Passport, photos rows, adoption records cascade)
  delete from public.pets where id in (select id from rb_pet);

  -- Businesses (memberships, profiles, locations, events cascade; logins stay)
  delete from public.import_jobs where organization_id in (select id from rb_org);
  delete from public.organization_candidate_dismissals where organization_id in (select id from rb_org);
  delete from public.organization_duplicate_review_cases where primary_organization_id in (select id from rb_org)
                                                            or possible_duplicate_organization_id in (select id from rb_org);
  update public.organization_onboarding_drafts set resolved_organization_id = null where resolved_organization_id in (select id from rb_org);
  update public.organizations set parent_organization_id = null
    where parent_organization_id in (select id from rb_org) and id not in (select id from rb_org);
  update public.pet_lifecycle_events set organization_id = null where organization_id in (select id from rb_org);
  delete from public.organizations where id in (select id from rb_org);

  foreach v_t in array v_tables loop
    execute format('alter table %s enable trigger user', v_t);
  end loop;

  -- Storage list for remove-storage.mjs: a private table, never granted to
  -- clients, dropped by remove-storage.mjs --finish.
  create table if not exists private.rebaseline_storage_paths(bucket_id text, name text, reason text,
    listed_at timestamptz not null default now(), removed_at timestamptz, primary key (bucket_id, name));
  revoke all on private.rebaseline_storage_paths from public, anon, authenticated;
  insert into private.rebaseline_storage_paths(bucket_id, name, reason) select bucket_id, name, reason from rb_storage
  on conflict do nothing;

  -- Safety checks: logins kept, nothing left, every trigger back on.
  if (select count(*) from auth.users) <> v_users or (select count(*) from public.profiles) <> v_profiles then
    raise exception 'A login changed; aborting';
  end if;
  if exists (select 1 from public.organizations where id in (select id from rb_org))
     or exists (select 1 from public.offers where id in (select id from rb_offer))
     or exists (select 1 from public.pets where id in (select id from rb_pet)) then
    raise exception 'A target row remains; aborting';
  end if;
  if exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgenabled = 'D'
             and t.tgrelid = any (select x::regclass from unnest(v_tables) x)) then
    raise exception 'A trigger is still disabled; aborting';
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (null, 'platform.demo_rebaseline', 'platform', null, 'success', v_counts);
  raise notice 'Applied: %', v_counts;
end
$apply$;

commit;

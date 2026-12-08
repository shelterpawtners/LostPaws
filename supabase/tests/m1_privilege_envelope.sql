-- M1 experimental candidate (#253): final privilege envelope after a full replay.
-- Read-only assertions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create temporary table m1_tables(name text) on commit drop;
insert into m1_tables values
  ('public.offer_version_scopes'), ('public.offer_version_scope_items'),
  ('public.offer_version_scope_group_confirmations'), ('public.offer_version_benefit_policies'),
  ('public.offer_version_benefits'), ('public.offer_claim_evidence_snapshots');

select ok((select bool_and(c.relrowsecurity) from m1_tables t join pg_class c on c.oid = t.name::regclass),
  'every M1 table has RLS enabled');
select ok((select bool_and(not has_table_privilege(r, t.name, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  from m1_tables t cross join unnest(array['anon','authenticated','service_role']) r),
  'no client role has table write, reference or trigger privileges');
select ok((select bool_and(not has_any_column_privilege(r, t.name, 'INSERT,UPDATE'))
  from m1_tables t cross join unnest(array['anon','authenticated','service_role']) r),
  'no client role has column-level write privileges');
select ok((select bool_and(not has_table_privilege('anon', t.name, 'SELECT')) from m1_tables t),
  'anon reads no M1 table');
select ok((select bool_and(has_table_privilege('authenticated', t.name, 'SELECT')) from m1_tables t
           where t.name <> 'public.offer_claim_evidence_snapshots'),
  'signed-in reads of the offer structure are granted explicitly and limited by RLS');
select is((select count(*)::integer from pg_policy p join m1_tables t on p.polrelid = t.name::regclass
           where p.polcmd <> 'r' or p.polroles <> array['authenticated'::regrole]::oid[]), 0,
  'every M1 policy is a signed-in read policy');
select is((select count(*)::integer from pg_policy p where p.polrelid = 'public.offer_claim_evidence_snapshots'::regclass), 0,
  'claim evidence has no client policy at all');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'S' and n.nspname = 'public' and c.relname like 'offer_version_scope_group_confirmations%'
    and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'USAGE')
         or has_sequence_privilege('service_role', c.oid, 'USAGE'))), 0,
  'no client role can use the confirmation identity sequence');

create temporary table m1_functions on commit drop as
  select p.oid, n.nspname, p.proname, p.prosecdef, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('private','public') and p.proname like 'm1\_%';

select is((select count(*)::integer from m1_functions), 17, 'all 17 M1 functions (13 + 4 from the N1 successor; R3b retired the side-table guard) are accounted for, all private');
select is((select count(*)::integer from m1_functions where nspname <> 'private'), 0, 'M1 adds no public RPC (no writer, no activation)');
select ok((select bool_and(exists(select 1 from unnest(proconfig) c where c = 'search_path=""')) from m1_functions),
  'every M1 function pins an empty search_path');
-- Exactly one exception (20261205194000, #311): the deferred benefit-tier trigger
-- runs at commit with the caller's rights, so it must be definer to call the
-- private tier rule. It remains non-executable by every client role (below).
select is((select array_agg(proname::text) from m1_functions where prosecdef), array['m1_check_benefit_tiers'],
  'only the deferred tier-check trigger runs as definer');
select ok((select bool_and(not has_function_privilege(r, oid, 'EXECUTE'))
  from m1_functions cross join unnest(array['anon','authenticated','service_role']) r),
  'no client role can execute M1 functions');

select * from finish();
rollback;

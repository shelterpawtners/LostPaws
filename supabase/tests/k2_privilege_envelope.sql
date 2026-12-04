-- K2 experimental candidate (#253): final privilege envelope after a full replay
-- (X1-10 / X1-21). Read-only assertions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create temporary table k2_tables(name text) on commit drop;
insert into k2_tables values
  ('public.market_sides'), ('public.organization_market_sides'), ('public.organization_market_side_events'),
  ('public.catalog_item_groups'), ('public.catalog_items'),
  ('public.catalog_item_group_revisions'), ('public.catalog_item_revisions');

select ok((select bool_and(c.relrowsecurity) from k2_tables t join pg_class c on c.oid = t.name::regclass),
  'every K2 table has RLS enabled');
select ok((select bool_and(not has_table_privilege(r, t.name, 'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
  from k2_tables t cross join unnest(array['anon','authenticated','service_role']) r),
  'no client role has table write, reference or trigger privileges');
select ok((select bool_and(not has_any_column_privilege(r, t.name, 'INSERT,UPDATE'))
  from k2_tables t cross join unnest(array['anon','authenticated','service_role']) r),
  'no client role has column-level write privileges');
select ok((select bool_and(not has_table_privilege('anon', t.name, 'SELECT')) from k2_tables t where t.name <> 'public.market_sides'),
  'anon reads only the market side reference table');
select ok((select bool_and(has_table_privilege('authenticated', t.name, 'SELECT')) from k2_tables t),
  'signed-in reads are granted explicitly and limited by RLS');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'S' and n.nspname = 'public' and c.relname like 'organization_market_side_events%'
    and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'USAGE'))), 0,
  'no client role can use the history identity sequence');

create temporary table k2_functions on commit drop as
  select p.oid, n.nspname, p.proname, p.prosecdef, p.proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'private' and (p.proname like 'k2\_%' or p.proname in
          ('market_sides_for_channel','legacy_channel_for_market_side','organization_market_side_is_active')))
     or (n.nspname = 'public' and p.proname in
          ('set_organization_market_side','save_catalog_item_group','set_catalog_item_group_status','save_catalog_item','set_catalog_item_status'));

select is((select count(*)::integer from k2_functions), 20, 'all 20 K2 functions (15 private, 5 RPCs) are accounted for');
select ok((select bool_and(exists(select 1 from unnest(proconfig) c where c = 'search_path=""')) from k2_functions),
  'every K2 function pins an empty search_path');
select is((select array_agg(proname::text order by proname::text collate "C") from k2_functions where prosecdef),
  array['k2_resolve_category_assignment','save_catalog_item','save_catalog_item_group',
        'set_catalog_item_group_status','set_catalog_item_status','set_organization_market_side'],
  'only the five RPCs and the category assignment resolver run as definer');
select ok((select bool_and(not has_function_privilege(r, oid, 'EXECUTE'))
  from k2_functions cross join unnest(array['anon','authenticated']) r
  where nspname = 'private' and proname <> 'k2_resolve_category_assignment'),
  'no client role can execute K2 private functions other than the self-authorizing resolver');
select ok(not has_function_privilege('anon', 'private.k2_resolve_category_assignment(uuid,uuid,boolean)', 'EXECUTE'),
  'anon cannot execute the category assignment resolver');
select ok(has_function_privilege('authenticated', 'private.k2_resolve_category_assignment(uuid,uuid,boolean)', 'EXECUTE'),
  'owners writing assignments under RLS can reach the resolver, which re-authorizes');
select ok((select bool_and(not has_function_privilege('anon', oid, 'EXECUTE')) from k2_functions where nspname = 'public'),
  'anon cannot execute K2 RPCs');
select ok((select bool_and(has_function_privilege('authenticated', oid, 'EXECUTE')) from k2_functions where nspname = 'public'),
  'signed-in users can call K2 RPCs, which authorize internally');

select * from finish();
rollback;

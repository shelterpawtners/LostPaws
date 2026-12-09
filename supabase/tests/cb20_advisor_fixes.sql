-- R5 CB20 (#442): guards for the database advisor fixes. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'private.all_https(text[])'::regprocedure),
  'private.all_https has a fixed search_path');
select ok(private.all_https(array['https://a.example']) and not private.all_https(array['http://a.example']),
  'private.all_https still checks https');
select is_empty($$
  select array_agg(i.indexrelid::regclass)
  from pg_index i join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private')
  group by i.indrelid, i.indkey::text, coalesce(i.indpred::text, ''), coalesce(i.indexprs::text, '')
  having count(*) > 1$$, 'no duplicate indexes');
-- Relationship foreign keys need a covering index. Actor columns (*_by) and
-- the append-only evidence snapshots are exempt (see the CB20 migration).
select is_empty($$
  select c.conrelid::regclass::text || '.' || c.conname
  from pg_constraint c
  join pg_namespace n on n.oid = c.connamespace and n.nspname in ('public', 'private')
  where c.contype = 'f'
    and c.conrelid <> 'public.offer_claim_evidence_snapshots'::regclass
    and not (array_length(c.conkey, 1) = 1
             and (select attname from pg_attribute where attrelid = c.conrelid and attnum = c.conkey[1]) like '%\_by')
    and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
                    and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey
                    and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] <@ c.conkey)$$,
  'every relationship foreign key has a covering index');

select * from finish();
rollback;

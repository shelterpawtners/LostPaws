begin;
select plan(6);

select has_schema('helpdesk', 'the support desk has its own schema');
select ok(not has_schema_privilege('anon', 'helpdesk', 'usage'), 'visitors cannot reach it');
select ok(not has_schema_privilege('authenticated', 'helpdesk', 'usage'), 'members cannot reach it');
select ok(
  has_table_privilege('helpdesk_app', 'helpdesk.conversation', 'select, insert, update, delete'),
  'the desk server can work its own tables'
);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private', 'auth') and c.relkind in ('r', 'v', 'm')
      and has_table_privilege('helpdesk_app', c.oid, 'select, insert, update, delete')
      and has_schema_privilege('helpdesk_app', n.oid, 'usage')),
  0,
  'the desk login can read or write none of our tables'
);
select ok(
  not (select rolcanlogin from pg_roles where rolname = 'helpdesk_app'),
  'no login or password comes with the migration'
);

select * from finish();
rollback;

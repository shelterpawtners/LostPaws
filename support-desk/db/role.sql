select 'create role helpdesk_app login' where not exists
  (select 1 from pg_roles where rolname = 'helpdesk_app') \gexec
alter role helpdesk_app password :'pw';
revoke all on schema helpdesk from public;
grant usage on schema helpdesk to helpdesk_app;
grant select, insert, update, delete on all tables in schema helpdesk to helpdesk_app;
grant usage, select on all sequences in schema helpdesk to helpdesk_app;

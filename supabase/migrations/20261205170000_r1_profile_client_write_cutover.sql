-- R1 profile cutover (INTERFACES.md "Business profile save", R1 change).
-- After the R1 app deploys, save_partner_profile (SECURITY DEFINER) is the only
-- writer of the five business profile tables. Direct client inserts, updates,
-- deletes and truncates are revoked from anon and authenticated. Reads, RLS
-- policies, service_role and the organizations.logo_path upload are unchanged.
-- Apply only after the R1 app is live: the previous app writes these tables
-- directly. Rollback: grant the same privileges back (r1_profile_cutover_rollback.sql).
-- Known effect: the legacy publish_partner_profile RPC is SECURITY INVOKER and
-- stops working for clients; the R1 app does not call it (publication goes
-- through save_partner_profile).

revoke insert, update, delete, truncate on table
  public.organization_partner_profiles,
  public.organization_private_contacts,
  public.organization_categories,
  public.organization_social_links,
  public.organization_business_hours
from anon, authenticated;

do $cutover$
begin
  if exists (
    select 1
    from information_schema.role_table_grants g
    where g.table_schema = 'public'
      and g.table_name in ('organization_partner_profiles', 'organization_private_contacts',
                           'organization_categories', 'organization_social_links',
                           'organization_business_hours')
      and g.grantee in ('anon', 'authenticated', 'PUBLIC')
      and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
  ) then
    raise exception 'R1 profile cutover incomplete: a client write privilege remains';
  end if;
  if exists (
    select 1
    from information_schema.column_privileges c
    where c.table_schema = 'public'
      and c.table_name in ('organization_partner_profiles', 'organization_private_contacts',
                           'organization_categories', 'organization_social_links',
                           'organization_business_hours')
      and c.grantee in ('anon', 'authenticated', 'PUBLIC')
      and c.privilege_type in ('INSERT', 'UPDATE')
  ) then
    raise exception 'R1 profile cutover incomplete: a column write privilege remains';
  end if;
end
$cutover$;

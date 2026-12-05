-- L3 EXPERIMENTAL CANDIDATE (#253). Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- Scoped LC-0 commerce integrity prerequisite for K2 (B08, I01, I02, B09):
-- organization status, verification, demo state and kind are platform-owned.
--
-- K2 derives side, catalog and history demo state from organizations.is_demo,
-- restricts marketplace sides to business kinds and requires an active
-- organization to activate or restore. Those inputs must not be writable by
-- tenants through direct table access.
--
-- Legitimate writers preserved (inventory in the L3 handoff):
--   * create_partner_organization runs with the caller's rights and inserts an
--     'active' partner organization: unaffected, because inserts are not
--     constrained here (initial values equal today's self-serve result);
--   * shelter onboarding inserts a 'submitted' shelter directly: unaffected;
--   * the profile editor and logo upload update contact, name and logo columns:
--     still allowed (only the protected columns below are guarded);
--   * platform admins (private.is_platform_admin), service-side roles and
--     migrations: unaffected.
-- Additive: no existing policy, grant, function or row is changed.

create function private.l3_guard_organization_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Only direct client updates are constrained. Definer RPCs run as their owner,
  -- and service or migration roles are trusted. Anonymous writes are left to
  -- RLS, which has no anonymous write policy on organizations.
  if current_user is distinct from 'authenticated' then
    return new;
  end if;
  if private.is_platform_admin() then
    return new;
  end if;

  if new.status is distinct from old.status
     or new.verified_at is distinct from old.verified_at
     or new.is_demo is distinct from old.is_demo
     or new.organization_type is distinct from old.organization_type
     or new.organization_type_code is distinct from old.organization_type_code
     or new.created_by is distinct from old.created_by
     or new.id is distinct from old.id then
    raise exception 'Only the platform can change organization status, verification, demo state, kind or provenance'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.l3_guard_organization_columns() from public, anon, authenticated;

create trigger organizations_l3_column_guard before update on public.organizations
  for each row execute function private.l3_guard_organization_columns();

-- DB-1 A fix (#253, #311): the deferred benefit-tier check failed at commit for
-- signed-in callers. Found by Codex on a real PostgREST commit:
-- https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7445487499
--
-- The two constraint triggers on offer_version_benefits and
-- offer_version_benefit_policies are deferred to commit. At commit they run
-- with the caller's rights (authenticated), not inside the definer RPC, so the
-- call to private.m1_assert_benefit_tiers was refused (42501). Making the
-- trigger function SECURITY DEFINER (owner postgres, empty search path) lets
-- the check run at commit for every writer. The rule itself is unchanged, and
-- private.m1_assert_benefit_tiers stays not executable by clients. These are
-- the only deferred triggers in the schema.
alter function private.m1_check_benefit_tiers() security definer;
alter function private.m1_check_benefit_tiers() set search_path = '';
revoke all on function private.m1_check_benefit_tiers() from public, anon, authenticated;

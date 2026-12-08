-- Retire the legacy publish_partner_profile RPC for clients (#253, #325).
--
-- Since the R1 profile cutover (20261205170000) this SECURITY INVOKER function
-- cannot write the profile table for a client, and the R1 app does not call it:
-- businesses publish with save_partner_profile(p_publication => 'publish').
-- It stays as the internal publication rule that save_partner_profile (a
-- SECURITY DEFINER function) calls, so the publication requirements are
-- unchanged. Only client execute is removed (#355 CLAUDE-6).
-- Rollback: grant execute on function public.publish_partner_profile(uuid) to authenticated;

revoke execute on function public.publish_partner_profile(uuid) from public, anon, authenticated;

comment on function public.publish_partner_profile(uuid) is
  'Retired for clients (2026-12-05). Internal publication rule of save_partner_profile; publish with save_partner_profile(p_publication => ''publish'').';

do $retire$
begin
  if has_function_privilege('authenticated', 'public.publish_partner_profile(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.publish_partner_profile(uuid)', 'EXECUTE') then
    raise exception 'publish_partner_profile retirement incomplete: a client can still execute it';
  end if;
end
$retire$;

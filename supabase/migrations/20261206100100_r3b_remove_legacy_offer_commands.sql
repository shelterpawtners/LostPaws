-- R3b step 2 (#311, R3 plan step 4): remove the legacy offer path.
--
-- Codex's run-4 inventory (#311) found no app call of these commands; the last
-- two calls were the conversion smoke fixture, retired with CODEX-23.
--
-- Removed public commands:
--   create_partner_offer, revise_partner_offer, set_partner_offer_state,
--   duplicate_partner_offer      -> create_structured_offer,
--                                   save_structured_offer_draft,
--                                   publish_structured_offer,
--                                   start_structured_offer_revision,
--                                   set_structured_offer_status
--   public_active_offers         -> public_structured_offers (the legacy list)
--   claim_offer                  -> claim_structured_offer
-- Kept: set_partner_offer_image_path (works for structured offers).
--
-- Conversion is retired too (decision recorded on #355 as CLAUDE-15): R3b step 1
-- ended every unconverted legacy offer, and after step 3 every offer has a
-- required side, so no offer can ever be converted again. Keeping
-- convert_legacy_offer would leave a command that can only fail.
--
-- Private helpers used only by the removed commands go with them.
-- private.all_https stays (the offers_image_urls_https_only check uses it).

drop function public.create_partner_offer(uuid, jsonb);
drop function public.revise_partner_offer(uuid, jsonb);
drop function public.set_partner_offer_state(uuid, text);
drop function public.duplicate_partner_offer(uuid);
drop function public.public_active_offers(uuid, public.market_channel, uuid);
drop function public.claim_offer(uuid, uuid);
drop function public.convert_legacy_offer(uuid, text);

drop function private.r3_convert_legacy_offer_core(uuid, text);
drop function private.db1a_refuse_structured_offer(uuid);
drop function private.db1a_refuse_structured_claim(uuid);
drop function private.assert_https_or_empty(text, text);

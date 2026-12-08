-- Hygiene (#311 Claude queue): anonymous callers have no reason to read
-- organization_private_contacts. RLS already returns no rows to anon; this
-- removes the leftover table grant so the Data API refuses the read outright
-- (42501). Signed-in members keep SELECT under RLS; writes stay with
-- save_partner_profile (R1 cutover). Public profile RPCs are security definer
-- and never expose private contacts.
revoke select on table public.organization_private_contacts from anon;

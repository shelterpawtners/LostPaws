-- PawsPort P4 (#558): one claimed offer, read by its stamp code.
--
--   * public.pawsport_claim(p_pet_id, p_claim_code) returns the claim a
--     PawsPort offer stamp links to (/pets/:petId/offers/:claimCode).
--   * Active Guardians only (primary or co-Guardian), and only their own
--     claims: the same scope as pawsport_offer_history (P-PP2-1). A claim of
--     another Guardian, a pet the caller is not an active Guardian of, an
--     unknown code and a malformed code all return no row, so the read cannot
--     be used to probe for codes or pets.
--   * The private redemption code is never returned. Only its sha256 digest is
--     stored (D5); the Guardian sees it once, when claiming. The claim code
--     (SPX-XXXX-XXX) is a readable, non-secret reference and cannot be
--     redeemed.
--   * Read only. No table, policy or stored data changes.

create function public.pawsport_claim(p_pet_id uuid, p_claim_code text)
returns table(claim_id uuid, claim_code text, status text, display_state text,
              claimed_at timestamptz, expires_at timestamptz, available_until timestamptz,
              redeemed_at timestamptz, offer_id uuid, offer_title text, offer_summary text,
              offer_details text, offer_terms text, offer_disclosure text,
              business_name text, business_logo_path text, redemption_instructions text,
              offer_starts_at timestamptz, offer_ends_at timestamptz, offer_open_ended boolean,
              scope_group_name text, scope_item_names text[], claimed_item_name text,
              tier_applied text, benefit jsonb, pet_id uuid, pet_name text, attribution text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(btrim(coalesce(p_claim_code, '')));
begin
  if v_uid is null then
    raise exception 'Sign in to see your PawsPort offers' using errcode = '42501';
  end if;
  if p_pet_id is null
     or v_code !~ '^SPX-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{3}$'
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    return;
  end if;

  return query
  select d.claim_id, c.claim_code, d.status, f.display_state,
         d.claimed_at, d.expires_at, f.available_until,
         f.redeemed_at, d.offer_id, d.offer_title, d.offer_summary,
         d.offer_details, d.offer_terms, d.offer_disclosure,
         d.business_name, f.business_logo_path, d.redemption_instructions,
         d.offer_starts_at, d.offer_ends_at, d.offer_open_ended,
         d.scope_group_name, d.scope_item_names, d.claimed_item_name,
         d.tier_applied, d.benefit, d.pet_id, d.pet_name, f.attribution
  from public.offer_claims c
  join public.offer_claim_details() d on d.claim_id = c.id
  join private.pp2_claim_facts() f on f.claim_id = c.id
  where c.claim_code = v_code
    and c.pet_id = p_pet_id
    and c.guardian_id = v_uid;
end $$;
revoke all on function public.pawsport_claim(uuid, text) from public, anon;
grant execute on function public.pawsport_claim(uuid, text) to authenticated;

comment on function public.pawsport_claim(uuid, text) is
  'PawsPort P4 (#558): the caller''s own claim for a pet they actively guard, by its readable claim code. Never returns the redemption code.';

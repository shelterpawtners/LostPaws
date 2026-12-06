-- R3 step 1 (#253, #311): a business converts its own legacy offer into a
-- structured draft. Founder direction 2026-12-05 (#355): "convert to
-- structured" and "we should not try keeping old ways". Held branch: merged to
-- `integration` only after R2 ships; production only in R3 with approval.
--
-- * In place: the offer keeps its id, image, claims and redemptions. Its
--   legacy versions stay as history (the M1 guard freezes published ones).
-- * The business chooses the side (Pets or People); a legacy channel that does
--   not match is set to the side's channel before the side is bound.
-- * A live legacy offer is paused, so nothing is listed or claimable on the old
--   terms. The structured draft copies the text, dates, limits and locations
--   and starts with the whole catalog as its scope. The business then sets the
--   standard and certified benefits (a pricing decision the legacy offer never
--   recorded), acknowledges the terms and publishes through the builder.
-- * Only business offers convert. Public programs and community resources
--   have no business that can accept terms (#355 CLAUDE-14), and an ended
--   offer stays as history.
-- Lock order: offer row, version row, then the side (inside the M1 guard).

create function public.convert_legacy_offer(p_offer_id uuid, p_market_side text)
returns table(offer_id uuid, offer_version_id uuid, version_number integer, draft_revision integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_live public.offer_versions;
  v_channel public.market_channel;
  v_draft record;
  v_version public.offer_versions;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null
     or not private.can_manage_org(v_offer.organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations g where g.id = v_offer.organization_id and g.status = 'active') then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  if private.db1a_is_structured_offer(v_offer.id) then
    raise exception 'This offer already uses the structured offer builder' using errcode = '23514';
  end if;
  if v_offer.classification <> 'partner_published' then
    raise exception 'Only business offers convert to the structured offer builder' using errcode = '23514';
  end if;
  select v.* into v_live from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if v_live.id is null then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  if v_offer.status = 'expired'
     or v_live.status in ('expired', 'archived', 'hidden')
     or (v_live.ends_at is not null and v_live.ends_at <= now()) then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  select s.legacy_channel into v_channel from public.market_sides s where s.code = p_market_side;
  if v_channel is null then
    raise exception 'Market side must be pets or people' using errcode = '22023';
  end if;
  if not private.organization_market_side_is_active(v_offer.organization_id, p_market_side) then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;

  -- Nothing stays listed or claimable on the legacy terms.
  if v_live.status in ('published', 'scheduled') then
    update public.offer_versions v set status = 'paused' where v.id = v_live.id;
  end if;
  if v_offer.status = 'active' then
    update public.offers o set status = 'suspended', suspended_at = now(), updated_at = now() where o.id = v_offer.id;
  end if;
  if v_offer.channel <> v_channel then
    update public.offers o set channel = v_channel, updated_at = now() where o.id = v_offer.id;
  end if;
  -- CLAUDE-1: the side is fixed here and never changes.
  insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by)
  values (v_offer.id, v_offer.organization_id, p_market_side, v_channel, v_uid);

  -- The builder's own revision copy: a published offer gets a new draft
  -- version; a never-published offer keeps its draft.
  select r.* into v_draft from public.start_structured_offer_revision(v_offer.id) r;
  select v.* into v_version from public.offer_versions v where v.id = v_draft.offer_version_id for update;
  -- Legacy eligibility is replaced by the reward form the business chooses.
  update public.offer_versions v set eligibility_kind = 'all_pets' where v.id = v_version.id;
  if not exists (select 1 from public.offer_locations l where l.offer_version_id = v_version.id) then
    insert into public.offer_locations(offer_version_id, applicability) values (v_version.id, 'online');
  end if;
  if not exists (select 1 from public.offer_version_scopes s where s.offer_version_id = v_version.id) then
    perform private.db1a_apply_draft(v_version, '{"scope":{"kind":"all"}}'::jsonb, v_uid);
  end if;
  perform private.db1a_mirror_unpublished(v_version.id);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.convert_legacy', 'offer', v_offer.id, 'success',
          jsonb_build_object('market_side', p_market_side, 'from_channel', v_offer.channel,
                             'from_version_id', v_live.id, 'version_id', v_version.id));
  return query
    select v.offer_id, v.id, v.version_number, v.draft_revision from public.offer_versions v where v.id = v_version.id;
end $$;
revoke all on function public.convert_legacy_offer(uuid, text) from public, anon;
grant execute on function public.convert_legacy_offer(uuid, text) to authenticated;

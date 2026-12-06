-- R3b step 1 (#311, #325 R3 milestone; #355 CLAUDE-14): end every legacy offer
-- that was not converted to the structured offer builder.
--
-- Founder direction 2026-12-05 (#355): "we should not try keeping old ways";
-- CLAUDE-14 answered "End them": public-program listings end and are not
-- converted. After this release no offer path other than the structured one
-- exists, so every unconverted legacy offer ends here.
--
-- Append-oriented and audited:
--   * one private.audit_events row per legacy offer (including offers that had
--     already ended), recording its prior offer and version status, channel,
--     classification and demo flag. The channel column is removed later in
--     R3b, so this row is where it stays on record;
--   * offers, versions, claims, redemptions and impact history are kept. Only
--     lifecycle columns change: the offer becomes 'expired' (the same end state
--     as set_structured_offer_status 'end'), its live or paused published
--     version becomes 'expired', and unpublished legacy drafts become 'archived'
--     so they can never be published later;
--   * a converted offer (one with a side) is untouched.
-- A legacy offer is one without an offer_market_sides row (INTERFACES.md).

insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
select null, 'offer.legacy_retired', 'offer', o.id, 'success',
  jsonb_build_object(
    'migration', '20261206100000_r3b_end_legacy_offers',
    'reason', 'R3b: the legacy offer path is removed; unconverted legacy offers end (#355 CLAUDE-14)',
    'organization_id', o.organization_id,
    'from_status', o.status,
    'version_id', o.current_version_id,
    'from_version_status', v.status,
    'channel', o.channel,
    'classification', o.classification,
    'is_demo', o.is_demo,
    'ended_here', o.status <> 'expired')
from public.offers o
left join public.offer_versions v on v.id = o.current_version_id
where not exists (select 1 from public.offer_market_sides b where b.offer_id = o.id)
order by o.created_at, o.id;

update public.offer_versions v
set status = 'expired'
from public.offers o
where o.current_version_id = v.id
  and not exists (select 1 from public.offer_market_sides b where b.offer_id = o.id)
  and v.published_at is not null
  and v.status in ('published', 'scheduled', 'paused');

update public.offer_versions v
set status = 'archived'
where v.status = 'draft'
  and v.published_at is null
  and not exists (select 1 from public.offer_market_sides b where b.offer_id = v.offer_id);

update public.offers o
set status = 'expired', updated_at = now()
where o.status <> 'expired'
  and not exists (select 1 from public.offer_market_sides b where b.offer_id = o.id);

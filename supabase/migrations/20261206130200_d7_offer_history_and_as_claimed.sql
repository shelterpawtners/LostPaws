-- D7 (#403): reads for offer change history (business) and "as claimed" (Guardian).
--
-- Editing already exists: start_structured_offer_revision works on active and
-- paused offers (#355 CLAUDE-22), the live version stays up until the change
-- is published, and published terms never change. Nothing is written here.
--
--   * structured_offer_history: every version of an offer, who created it,
--     when it was published, the fields that differ from the version before,
--     and the version's terms for a side-by-side view.
--   * structured_offer_change_events: the offer's audit trail (create, save,
--     acknowledge, publish, revision, status changes) with who and when.
--     Both are for the offer's own business only (can_manage_org).
--   * offer_claim_details: the Guardian's claims, each rendered from its
--     frozen claimed version and claim-time evidence (#355 CLAUDE-23: no
--     images are stored). Replaces nothing on production; D5 introduced it
--     on integration only.

-------------------------------------------------------------------------------
-- 1. Business: version history and change events
-------------------------------------------------------------------------------
-- The fields compared between consecutive versions (projection keys).
create function private.d7_history_fields() returns text[]
language sql immutable set search_path = '' as $$
  select array['title', 'summary', 'details', 'terms', 'redemption_instructions', 'disclosure', 'destination_url',
               'applicability', 'starts_at', 'ends_at', 'open_ended', 'scope_kind', 'scope_group_name',
               'scope_item_names', 'reward_form', 'standard_benefit', 'certified_benefit', 'per_guardian_limit',
               'per_pet_limit', 'availability_limit', 'event_id']
$$;
revoke all on function private.d7_history_fields() from public, anon, authenticated;

-- A person's name as the business sees it: only people who are (or were)
-- members of the business are named; anyone else is the platform.
create function private.d7_actor(p_organization_id uuid, p_actor_id uuid)
returns table(actor_kind text, actor_name text)
language sql stable set search_path = '' as $$
  select case when p_actor_id is null then 'system'
              when exists (select 1 from public.organization_memberships m
                           where m.organization_id = p_organization_id and m.user_id = p_actor_id) then 'member'
              else 'platform' end,
         case when exists (select 1 from public.organization_memberships m
                           where m.organization_id = p_organization_id and m.user_id = p_actor_id)
              then (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_actor_id) end
$$;
revoke all on function private.d7_actor(uuid, uuid) from public, anon, authenticated;

create function private.d7_assert_offer_reader(p_offer_id uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_org uuid;
begin
  select o.organization_id into v_org from public.offers o where o.id = p_offer_id;
  if (select auth.uid()) is null or v_org is null
     or not private.can_manage_org(v_org, array['owner', 'administrator', 'publisher', 'member']) then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  return v_org;
end $$;
revoke all on function private.d7_assert_offer_reader(uuid) from public, anon, authenticated;

create function public.structured_offer_history(p_offer_id uuid)
returns table(offer_version_id uuid, version_number integer, status text, is_current boolean,
              created_at timestamptz, created_by_kind text, created_by_name text, published_at timestamptz,
              changed_fields text[], terms jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_org uuid := private.d7_assert_offer_reader(p_offer_id);
begin
  return query
  with versions as (
    select v.id, v.version_number, v.status, v.created_at, v.created_by, v.published_at,
           (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(pr)) e
            where e.key = any (private.d7_history_fields())) as terms
    from public.offer_versions v
    cross join lateral private.db1a_offer_projection(v.id) pr
    where v.offer_id = p_offer_id
  )
  select x.id, x.version_number, x.status, x.id = o.current_version_id,
         x.created_at, a.actor_kind, a.actor_name, x.published_at,
         case when prev.terms is null then null
              else array(select f from unnest(private.d7_history_fields()) f
                         where x.terms -> f is distinct from prev.terms -> f) end,
         x.terms
  from versions x
  join public.offers o on o.id = p_offer_id
  cross join lateral private.d7_actor(v_org, x.created_by) a
  left join lateral (select p.terms from versions p where p.version_number < x.version_number
                     order by p.version_number desc limit 1) prev on true
  order by x.version_number desc;
end $$;
revoke all on function public.structured_offer_history(uuid) from public, anon;
grant execute on function public.structured_offer_history(uuid) to authenticated;

create function public.structured_offer_change_events(p_offer_id uuid)
returns table(occurred_at timestamptz, action text, actor_kind text, actor_name text,
              offer_version_id uuid, details jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_org uuid := private.d7_assert_offer_reader(p_offer_id);
begin
  return query
  select a.created_at, a.action, w.actor_kind, w.actor_name,
         case when a.context->>'version_id' ~ '^[0-9a-f-]{36}$' then (a.context->>'version_id')::uuid end,
         coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(a.context) e
                   where e.key in ('version_number', 'from_version_id', 'status', 'fields', 'open_ended',
                                   'draft_revision', 'reason', 'tier')), '{}'::jsonb)
  from private.audit_events a
  cross join lateral private.d7_actor(v_org, a.actor_id) w
  where a.target_type = 'offer' and a.target_id = p_offer_id
  order by a.created_at desc, a.id desc;
end $$;
revoke all on function public.structured_offer_change_events(uuid) from public, anon;
grant execute on function public.structured_offer_change_events(uuid) to authenticated;

create index if not exists audit_events_target_idx on private.audit_events(target_type, target_id, created_at desc);

-------------------------------------------------------------------------------
-- 2. Guardian: claims as claimed
-------------------------------------------------------------------------------
-- p_claim_id null: all the caller's claims, newest first. Only the claim's own
-- Guardian gets rows. Terms come from the claimed (frozen) version; tier,
-- benefit and the claimed item from the claim-time evidence. The business
-- name and pet name and photo are current; pet fields only while the caller
-- is still the pet's active Guardian.
create function public.offer_claim_details(p_claim_id uuid default null)
returns table(claim_id uuid, status text, claimed_at timestamptz, expires_at timestamptz,
              offer_id uuid, offer_version_id uuid, version_number integer, offer_published_at timestamptz,
              offer_title text, offer_summary text, offer_details text, offer_terms text, offer_disclosure text,
              business_name text, redemption_instructions text, applicability text[],
              offer_starts_at timestamptz, offer_ends_at timestamptz, offer_open_ended boolean,
              scope_kind text, scope_group_name text, scope_item_names text[], claimed_item_name text,
              tier_applied text, benefit jsonb, pet_id uuid, pet_name text, pet_photo_path text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.status, c.claimed_at, c.expires_at,
         c.offer_id, c.offer_version_id, pr.version_number, pr.published_at,
         pr.title, pr.summary, pr.details, pr.terms, pr.disclosure,
         pr.business_name, pr.redemption_instructions, pr.applicability,
         pr.starts_at, pr.ends_at, pr.open_ended,
         pr.scope_kind, pr.scope_group_name, pr.scope_item_names,
         (select ir.display_name from public.catalog_item_revisions ir
          where ir.item_id = e.evaluated_item_id and ir.revision = e.evaluated_item_revision),
         e.tier_applied,
         case when e.tier_applied is not null then private.db1a_benefit_json(e.offer_version_id, e.tier_applied) end,
         c.pet_id, pp.pet_name, pp.pet_photo_path
  from public.offer_claims c
  cross join lateral private.db1a_offer_projection(c.offer_version_id) pr
  left join public.offer_claim_evidence_snapshots e on e.claim_id = c.id
  left join lateral private.d5_claim_pet(c.pet_id, (select auth.uid())) pp on true
  where c.guardian_id = (select auth.uid())
    and (p_claim_id is null or c.id = p_claim_id)
  order by c.claimed_at desc, c.id
$$;
revoke all on function public.offer_claim_details(uuid) from public, anon;
grant execute on function public.offer_claim_details(uuid) to authenticated;

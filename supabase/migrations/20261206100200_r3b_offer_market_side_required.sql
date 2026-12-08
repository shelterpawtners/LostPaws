-- R3b step 3 (#311, R3 plan step 2): every offer has one required, immutable
-- side on the offer itself. The separate side table and the legacy channel go.
--
--   * offers.market_side (pets or people) is required. Structured offers take
--     the side from their offer_market_sides row; the legacy offers ended in
--     step 1 take it from their channel ('pet' -> pets, 'rave' -> people, and
--     'shared' -> pets, the platform's core side; #355 CLAUDE-15). Their
--     original channel is on record in the step 1 audit rows.
--   * create_structured_offer's idempotency key (client_request_id,
--     request_hash) moves to offers.
--   * The scope, benefit-policy and claim-evidence tables point at
--     offers(id, organization_id, market_side) directly.
--   * offer_market_sides is dropped. offers.channel, market_sides.legacy_channel,
--     the 'shared' channel and the market_channel type are retired.
--   * One guard for every writer: a new offer's business must be active on its
--     side (as the side table's guard required), and an offer's business, side
--     and request key never change (founder direction 5, 2026-12-05).
--   * Every function that read the side table now reads offers. Behavior and
--     error codes are unchanged; the version and child-term guards now apply
--     to every offer, since no legacy offer remains.

-------------------------------------------------------------------------------
-- 1. The side on the offer
-------------------------------------------------------------------------------
alter table public.offers
  add column market_side text,
  add column client_request_id uuid,
  add column request_hash text;

update public.offers o
set market_side = b.market_side, client_request_id = b.client_request_id, request_hash = b.request_hash
from public.offer_market_sides b
where b.offer_id = o.id;

update public.offers o
set market_side = case o.channel when 'rave' then 'people' else 'pets' end
where o.market_side is null;

alter table public.offers
  alter column market_side set not null,
  add constraint offers_market_side_fkey foreign key (market_side)
    references public.market_sides(code) on update restrict on delete restrict,
  add constraint offers_request_shape check ((client_request_id is null) = (request_hash is null)),
  add constraint offers_org_request_key unique (organization_id, client_request_id),
  -- #355 CLAUDE-14: public programs and community resources are not business
  -- deals. Their ended rows stay as history; none can be live again.
  add constraint offers_business_offers_only check (classification = 'partner_published' or status = 'expired');
create unique index offers_id_org_side_uidx on public.offers(id, organization_id, market_side);
create index offers_side_status_idx on public.offers(market_side, status);

-------------------------------------------------------------------------------
-- 2. Scope, benefit policy and claim evidence point at offers
-------------------------------------------------------------------------------
alter table public.offer_version_scopes
  drop constraint offer_version_scopes_offer_id_organization_id_market_side_fkey,
  add constraint offer_version_scopes_offer_side_fkey foreign key (offer_id, organization_id, market_side)
    references public.offers(id, organization_id, market_side) on update restrict on delete restrict;
alter table public.offer_version_benefit_policies
  drop constraint offer_version_benefit_policie_offer_id_organization_id_mar_fkey,
  add constraint offer_version_benefit_policies_offer_side_fkey foreign key (offer_id, organization_id, market_side)
    references public.offers(id, organization_id, market_side) on update restrict on delete restrict;
alter table public.offer_claim_evidence_snapshots
  drop constraint offer_claim_evidence_snapshot_offer_id_organization_id_mar_fkey,
  add constraint offer_claim_evidence_snapshots_offer_side_fkey foreign key (offer_id, organization_id, market_side)
    references public.offers(id, organization_id, market_side) on update restrict on delete restrict;

-------------------------------------------------------------------------------
-- 3. One guard for every writer of offers
-------------------------------------------------------------------------------
create function private.r3b_guard_offer_side() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_side_active boolean;
  v_side_demo boolean;
begin
  if tg_op = 'INSERT' then
    if new.market_side is null then
      return new; -- the not-null constraint refuses it (23502)
    end if;
    select l.side_active, l.side_demo into v_side_active, v_side_demo
    from private.k2_lock_market_side(new.organization_id, new.market_side) l;
    if not v_side_active then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
    new.is_demo := new.is_demo or v_side_demo;
    return new;
  end if;
  if new.market_side is distinct from old.market_side
     or new.organization_id is distinct from old.organization_id
     or new.client_request_id is distinct from old.client_request_id
     or new.request_hash is distinct from old.request_hash then
    raise exception 'An offer''s business, side and request key never change' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.r3b_guard_offer_side() from public, anon, authenticated;

create trigger offers_r3b_side_guard before insert or update on public.offers
  for each row execute function private.r3b_guard_offer_side();

-------------------------------------------------------------------------------
-- 4. Functions that read the side table now read offers
-------------------------------------------------------------------------------
create or replace function private.db1a_lock_offer_for_writer(p_offer_id uuid) returns public.offers
language plpgsql set search_path = '' as $$
declare
  v_offer public.offers;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null
     or not private.can_manage_org(v_offer.organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations g where g.id = v_offer.organization_id and g.status = 'active') then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  return v_offer;
end $$;

create or replace function public.preview_structured_offer(p_offer_version_id uuid)
returns table(ready boolean, issues text[], offer jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_issues text[];
begin
  if (select auth.uid()) is null or not exists (
       select 1 from public.offer_versions v join public.offers o on o.id = v.offer_id
       where v.id = p_offer_version_id
         and private.can_manage_org(o.organization_id, array['owner','administrator','publisher','member'])) then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  v_issues := private.db1a_offer_issues(p_offer_version_id);
  return query select cardinality(v_issues) = 0, v_issues,
    (select to_jsonb(p) from private.db1a_offer_projection(p_offer_version_id) p);
end $$;

CREATE OR REPLACE FUNCTION public.claim_structured_offer(p_offer_id uuid, p_pet_id uuid DEFAULT NULL::uuid, p_item_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(claim_id uuid, redeem_code text, expires_at timestamp with time zone, tier_applied text, benefit jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_version public.offer_versions;
  v_binding public.offers;
  v_scope public.offer_version_scopes;
  v_form text;
  v_benefit public.offer_version_benefits;
  v_item uuid;
  v_item_revision integer;
  v_group_revision integer;
  v_claim uuid := gen_random_uuid();
  v_token uuid := gen_random_uuid();
  v_raw text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  v_expires timestamptz;
  v_used integer;
  v_demo boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  select o.* into v_binding from public.offers o where o.id = p_offer_id;
  if v_offer.id is null or v_binding.id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;
  select v.* into v_version from public.offer_versions v where v.id = v_offer.current_version_id for update;
  if v_offer.status <> 'active'
     or v_version.status not in ('published', 'scheduled') or v_version.published_at is null
     or (v_version.starts_at is not null and v_version.starts_at > now())
     or (v_version.ends_at is not null and v_version.ends_at <= now())
     or not exists (select 1 from public.organizations g where g.id = v_offer.organization_id and g.status = 'active')
     or not private.organization_market_side_is_active(v_binding.organization_id, v_binding.market_side) then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  select p.reward_form into v_form from public.offer_version_benefit_policies p where p.offer_version_id = v_version.id;
  if v_form = 'certified_only' then
    raise exception 'Certified claims open later' using errcode = '23514';
  end if;
  -- IF-05 is not built: every claim applies the standard tier.
  select b.* into v_benefit from public.offer_version_benefits b
  where b.offer_version_id = v_version.id and b.tier = 'standard';
  if v_benefit.id is null then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  if p_pet_id is not null and not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Pet is not under your guardianship' using errcode = '42501';
  end if;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_version.id;
  v_item := private.r3_claim_item(v_version.id, p_item_id);
  if v_scope.scope_kind = 'group' and private.m1_group_scope_state(v_version.id) <> 'connected' then
    raise exception 'Offer is not claimable' using errcode = '23514';
  end if;

  -- Limits (same semantics as the legacy claim).
  select count(*) into v_used from public.offer_claims c
  where c.offer_version_id = v_version.id and c.status in ('claimed', 'reserved', 'utilized');
  if v_version.availability_limit is not null and v_used >= v_version.availability_limit then
    raise exception 'Offer inventory is no longer available' using errcode = '23514';
  end if;
  if v_version.per_user_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.guardian_id = v_uid and c.status <> 'cancelled') >= v_version.per_user_limit then
    raise exception 'Per-user claim limit reached' using errcode = '23514';
  end if;
  if p_pet_id is not null and v_version.per_pet_limit is not null and (
       select count(*) from public.offer_claims c
       where c.offer_version_id = v_version.id and c.pet_id = p_pet_id and c.status <> 'cancelled') >= v_version.per_pet_limit then
    raise exception 'Per-pet claim limit reached' using errcode = '23514';
  end if;

  v_expires := least(now() + make_interval(days => v_version.claim_window_days), coalesce(v_version.ends_at, 'infinity'));
  v_demo := private.m1_offer_demo_state(v_offer.id);
  insert into private.secure_tokens(id, purpose, token_digest, target_type, target_id, expires_at, created_by)
  values (v_token, 'guardian_redemption', encode(extensions.digest(v_raw, 'sha256'), 'hex'), 'offer_claim', v_claim, v_expires, v_uid);
  insert into public.offer_claims(id, offer_id, offer_version_id, guardian_id, pet_id, status, expires_at, token_id, is_demo)
  values (v_claim, v_offer.id, v_version.id, v_uid, p_pet_id, 'claimed', v_expires, v_token, v_demo);

  if v_scope.item_group_id is not null then
    select g.revision into v_group_revision from public.catalog_item_groups g where g.id = v_scope.item_group_id;
  end if;
  if v_item is not null then
    select i.revision into v_item_revision from public.catalog_items i where i.id = v_item;
  end if;
  insert into public.offer_claim_evidence_snapshots(claim_id, offer_id, offer_version_id, organization_id, market_side,
    tier_applied, benefit_id, scope_kind, item_group_id, item_group_revision, evaluated_item_id, evaluated_item_revision)
  values (v_claim, v_offer.id, v_version.id, v_binding.organization_id, v_binding.market_side,
    'standard', v_benefit.id, v_scope.scope_kind, v_scope.item_group_id, v_group_revision, v_item, v_item_revision);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.claim', 'offer_claim', v_claim, 'success',
          jsonb_build_object('offer_id', v_offer.id, 'version_id', v_version.id, 'tier', 'standard'));
  return query select v_claim, v_raw, v_expires, 'standard'::text, private.db1a_benefit_json(v_version.id, 'standard');
end $function$
;
CREATE OR REPLACE FUNCTION public.create_structured_offer(p_organization_id uuid, p_market_side text, p_draft jsonb DEFAULT '{}'::jsonb, p_request_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(offer_id uuid, offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_hash text;
  v_existing public.offers;
  v_offer uuid := gen_random_uuid();
  v_version public.offer_versions;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.can_manage_org(p_organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations o where o.id = p_organization_id and o.status = 'active') then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if p_market_side is null or not exists (select 1 from public.market_sides s where s.code = p_market_side) then
    raise exception 'Market side must be pets or people' using errcode = '22023';
  end if;
  if p_request_id is not null then
    v_hash := md5(jsonb_build_object('side', p_market_side, 'draft', coalesce(p_draft, '{}'::jsonb))::text);
    -- Serialize retries of the same request id.
    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || p_request_id::text, 0));
    select o.* into v_existing from public.offers o
    where o.organization_id = p_organization_id and o.client_request_id = p_request_id;
    if found then
      if v_existing.request_hash <> v_hash then
        raise exception 'Request id was already used with different details' using errcode = '22023';
      end if;
      return query
        select v.offer_id, v.id, v.version_number, v.draft_revision, false
        from public.offer_versions v where v.offer_id = v_existing.id
        order by v.version_number limit 1;
      return;
    end if;
  end if;
  if not private.organization_market_side_is_active(p_organization_id, p_market_side) then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;

  -- CLAUDE-1: the side is fixed here and never changes (offers_r3b_side_guard).
  insert into public.offers(id, organization_id, created_by, market_side, title, summary, category, classification,
                            status, client_request_id, request_hash)
  values (v_offer, p_organization_id, v_uid, p_market_side, '', '', 'General', 'partner_published', 'draft',
          p_request_id, v_hash);
  insert into public.offer_versions(offer_id, version_number, title, summary, status, created_by,
                                    eligibility_kind, claim_window_days)
  values (v_offer, 1, '', '', 'draft', v_uid, 'all_pets', 30)
  returning * into v_version;
  insert into public.offer_locations(offer_version_id, applicability) values (v_version.id, 'online');
  update public.offers o set current_version_id = v_version.id where o.id = v_offer;

  perform private.db1a_apply_draft(v_version, coalesce(p_draft, '{}'::jsonb), v_uid);
  perform private.db1a_mirror_unpublished(v_version.id);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.create', 'offer', v_offer, 'success',
          jsonb_build_object('organization_id', p_organization_id, 'market_side', p_market_side, 'version_id', v_version.id));
  return query select v_offer, v_version.id, 1, 0, true;
end $function$
;
CREATE OR REPLACE FUNCTION private.db1a_apply_draft_core(p_version offer_versions, p_draft jsonb, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_binding public.offers;
  v_key text;
  v_title text;
  v_summary text;
  v_starts timestamptz;
  v_ends timestamptz;
  v_url text;
  v_applicability text;
  v_scope jsonb;
  v_scope_kind text;
  v_group uuid;
  v_items uuid[];
  v_existing public.offer_version_scopes;
  v_form text;
  v_benefits jsonb;
  v_tier text;
  v_b jsonb;
  v_kind text;
  v_bkey text;
  v_group_revision integer;
begin
  if p_draft is null then
    return;
  end if;
  if jsonb_typeof(p_draft) <> 'object' then
    raise exception 'The draft must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_draft) loop
    if v_key not in ('title','summary','details','terms','redemption_instructions','disclosure','starts_at',
                     'ends_at','destination_url','applicability','scope','reward_form','benefits',
                     'per_guardian_limit','per_pet_limit','availability_limit') then
      raise exception 'Unknown draft field: %', v_key using errcode = '22023';
    end if;
  end loop;
  select o.* into v_binding from public.offers o where o.id = p_version.offer_id;

  -- Terms of the version itself.
  v_title := case when p_draft ? 'title' then coalesce(private.db1a_text(p_draft->'title', 'Title'), '') else p_version.title end;
  v_summary := case when p_draft ? 'summary' then coalesce(private.db1a_text(p_draft->'summary', 'Summary'), '') else p_version.summary end;
  if char_length(v_title) > 160 then
    raise exception 'Title is at most 160 characters' using errcode = '22023';
  end if;
  v_starts := case when p_draft ? 'starts_at' then private.db1a_time(p_draft->'starts_at', 'Start') else p_version.starts_at end;
  v_ends := case when p_draft ? 'ends_at' then private.db1a_time(p_draft->'ends_at', 'End') else p_version.ends_at end;
  if v_starts is not null and v_ends is not null and v_ends <= v_starts then
    raise exception 'The end must be after the start' using errcode = '22023';
  end if;
  v_url := case when p_draft ? 'destination_url' then private.db1a_text(p_draft->'destination_url', 'Link') else p_version.source_url end;
  if v_url is not null and (v_url !~* '^https://[^[:space:]]+$' or char_length(v_url) > 2048) then
    raise exception 'The link must be an https:// address' using errcode = '22023';
  end if;
  update public.offer_versions v set
    title = v_title,
    summary = v_summary,
    details = case when p_draft ? 'details' then private.db1a_text(p_draft->'details', 'Details') else v.details end,
    terms = case when p_draft ? 'terms' then private.db1a_text(p_draft->'terms', 'Terms') else v.terms end,
    redemption_instructions = case when p_draft ? 'redemption_instructions'
      then private.db1a_text(p_draft->'redemption_instructions', 'Redemption instructions') else v.redemption_instructions end,
    disclosure = case when p_draft ? 'disclosure' then private.db1a_text(p_draft->'disclosure', 'Disclosure') else v.disclosure end,
    starts_at = v_starts,
    ends_at = v_ends,
    source_url = v_url
  where v.id = p_version.id;

  -- Claim limits set by the business (#355, owner answer 2026-12-05). Empty
  -- means no limit; claims enforce them per offer version.
  if p_draft ? 'per_guardian_limit' or p_draft ? 'per_pet_limit' or p_draft ? 'availability_limit' then
    if coalesce(private.db1a_int(p_draft->'per_guardian_limit', 'Limit per Guardian'), 1) < 1
       or coalesce(private.db1a_int(p_draft->'per_pet_limit', 'Limit per pet'), 1) < 1
       or coalesce(private.db1a_int(p_draft->'availability_limit', 'Total available'), 1) < 1
       or coalesce(private.db1a_int(p_draft->'per_guardian_limit', 'Limit per Guardian'), 0) > 100000
       or coalesce(private.db1a_int(p_draft->'per_pet_limit', 'Limit per pet'), 0) > 100000
       or coalesce(private.db1a_int(p_draft->'availability_limit', 'Total available'), 0) > 1000000000 then
      raise exception 'Limits are whole numbers of at least 1, or empty for no limit' using errcode = '22023';
    end if;
    update public.offer_versions v set
      per_user_limit = case when p_draft ? 'per_guardian_limit'
        then private.db1a_int(p_draft->'per_guardian_limit', 'Limit per Guardian')::integer else v.per_user_limit end,
      per_pet_limit = case when p_draft ? 'per_pet_limit'
        then private.db1a_int(p_draft->'per_pet_limit', 'Limit per pet')::integer else v.per_pet_limit end,
      availability_limit = case when p_draft ? 'availability_limit'
        then private.db1a_int(p_draft->'availability_limit', 'Total available')::integer else v.availability_limit end
    where v.id = p_version.id;
  end if;

  if p_draft ? 'applicability' then
    v_applicability := private.db1a_text(p_draft->'applicability', 'Where it applies');
    if v_applicability is null or v_applicability not in ('online','all_organization_locations','national') then
      raise exception 'Where it applies must be online, all_organization_locations or national' using errcode = '22023';
    end if;
    delete from public.offer_locations l where l.offer_version_id = p_version.id;
    insert into public.offer_locations(offer_version_id, applicability) values (p_version.id, v_applicability);
  end if;

  -- Scope: all, one group, or explicit items. Re-sending the same group keeps
  -- its revision anchor (N1 R3); reconnection after a restore is explicit.
  if p_draft ? 'scope' then
    v_scope := p_draft->'scope';
    if jsonb_typeof(v_scope) <> 'object' then
      raise exception 'Scope must be an object' using errcode = '22023';
    end if;
    for v_key in select jsonb_object_keys(v_scope) loop
      if v_key not in ('kind','group_id','item_ids','confirm_reconnection') then
        raise exception 'Unknown scope field: %', v_key using errcode = '22023';
      end if;
    end loop;
    v_scope_kind := private.db1a_text(v_scope->'kind', 'Scope kind');
    if v_scope_kind is null or v_scope_kind not in ('all','group','items') then
      raise exception 'Scope kind must be all, group or items' using errcode = '22023';
    end if;
    v_group := private.db1a_uuid(v_scope->'group_id', 'Group');
    if (v_scope_kind = 'group') <> (v_group is not null) then
      raise exception 'A group scope names exactly one group' using errcode = '22023';
    end if;
    if v_scope_kind = 'items' then
      if jsonb_typeof(v_scope->'item_ids') is distinct from 'array' or jsonb_array_length(v_scope->'item_ids') = 0 then
        raise exception 'An items scope lists at least one item' using errcode = '22023';
      end if;
      select array_agg(distinct private.db1a_uuid(e, 'Item')) into v_items
      from jsonb_array_elements(v_scope->'item_ids') e;
    elsif v_scope ? 'item_ids' and jsonb_typeof(v_scope->'item_ids') <> 'null' then
      raise exception 'Only an items scope lists items' using errcode = '22023';
    end if;
    if (v_scope ? 'confirm_reconnection') and jsonb_typeof(v_scope->'confirm_reconnection') not in ('boolean','null') then
      raise exception 'confirm_reconnection must be true or false' using errcode = '22023';
    end if;

    select s.* into v_existing from public.offer_version_scopes s where s.offer_version_id = p_version.id for update;
    if v_existing.offer_version_id is not null
       and (v_existing.scope_kind <> v_scope_kind or v_existing.item_group_id is distinct from v_group) then
      delete from public.offer_version_scope_items si where si.offer_version_id = p_version.id;
      delete from public.offer_version_scopes s where s.offer_version_id = p_version.id;
      v_existing := null;
    end if;
    if v_existing.offer_version_id is null then
      insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind,
                                              item_group_id, created_by, updated_by)
      values (p_version.id, p_version.offer_id, v_binding.organization_id, v_binding.market_side, v_scope_kind,
              v_group, p_actor, p_actor);
    else
      update public.offer_version_scopes s set updated_by = p_actor where s.offer_version_id = p_version.id;
    end if;
    if v_scope_kind = 'items' then
      delete from public.offer_version_scope_items si
      where si.offer_version_id = p_version.id and si.item_id <> all (v_items);
      insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, created_by)
      select p_version.id, i, v_binding.organization_id, v_binding.market_side, p_actor
      from unnest(v_items) i
      where not exists (select 1 from public.offer_version_scope_items si
                        where si.offer_version_id = p_version.id and si.item_id = i);
    end if;
    if v_scope_kind = 'group' and coalesce((v_scope->>'confirm_reconnection')::boolean, false)
       and private.m1_group_scope_state(p_version.id) = 'reconnection_required' then
      select g.revision into v_group_revision from public.catalog_item_groups g where g.id = v_group;
      insert into public.offer_version_scope_group_confirmations(offer_version_id, item_group_id, group_revision,
                                                                organization_id, market_side, confirmed_by)
      values (p_version.id, v_group, v_group_revision, v_binding.organization_id, v_binding.market_side, p_actor);
    end if;
  end if;

  -- Reward form (the benefit policy row), then the tiers.
  if p_draft ? 'reward_form' then
    v_form := private.db1a_text(p_draft->'reward_form', 'Reward form');
    if v_form is null or v_form not in ('greater_value','certified_only','doubled') then
      raise exception 'Reward form must be greater_value, certified_only or doubled' using errcode = '22023';
    end if;
    insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side,
                                                      reward_form, created_by, updated_by)
    values (p_version.id, p_version.offer_id, v_binding.organization_id, v_binding.market_side, v_form, p_actor, p_actor)
    on conflict (offer_version_id) do update set reward_form = excluded.reward_form, updated_by = excluded.updated_by;
  end if;

  if p_draft ? 'benefits' then
    v_benefits := p_draft->'benefits';
    if jsonb_typeof(v_benefits) <> 'object' then
      raise exception 'Benefits must be an object' using errcode = '22023';
    end if;
    for v_key in select jsonb_object_keys(v_benefits) loop
      if v_key not in ('standard','certified') then
        raise exception 'Unknown benefit tier: %', v_key using errcode = '22023';
      end if;
    end loop;
    if not exists (select 1 from public.offer_version_benefit_policies p where p.offer_version_id = p_version.id) then
      raise exception 'Choose a reward form before the benefits' using errcode = '23514';
    end if;
    foreach v_tier in array array['standard','certified'] loop
      continue when not v_benefits ? v_tier;
      v_b := v_benefits->v_tier;
      if v_b is null or jsonb_typeof(v_b) = 'null' then
        delete from public.offer_version_benefits b where b.offer_version_id = p_version.id and b.tier = v_tier;
        continue;
      end if;
      if jsonb_typeof(v_b) <> 'object' then
        raise exception 'A benefit must be an object or null' using errcode = '22023';
      end if;
      for v_bkey in select jsonb_object_keys(v_b) loop
        if v_bkey not in ('kind','percent_bps','amount_minor','currency_code','buy_quantity','reward_quantity',
                          'get_discount_bps','free_item_id','free_item_label') then
          raise exception 'Unknown benefit field: %', v_bkey using errcode = '22023';
        end if;
      end loop;
      v_kind := private.db1a_text(v_b->'kind', 'Benefit kind');
      if v_kind is null or v_kind not in ('percent_off','amount_off','free_item','buy_x_get_y') then
        raise exception 'Benefit kind must be percent_off, amount_off, free_item or buy_x_get_y' using errcode = '22023';
      end if;
      begin
        insert into public.offer_version_benefits as b(offer_version_id, organization_id, market_side, tier, benefit_kind,
          percent_bps, amount_minor, currency_code, buy_quantity, reward_quantity, get_discount_bps,
          free_item_id, free_item_label, created_by, updated_by)
        values (p_version.id, v_binding.organization_id, v_binding.market_side, v_tier, v_kind,
          private.db1a_int(v_b->'percent_bps', 'Percentage'),
          private.db1a_int(v_b->'amount_minor', 'Amount'),
          upper(private.db1a_text(v_b->'currency_code', 'Currency')),
          private.db1a_int(v_b->'buy_quantity', 'Purchase quantity'),
          private.db1a_int(v_b->'reward_quantity', 'Reward quantity'),
          private.db1a_int(v_b->'get_discount_bps', 'Discount on the free items'),
          private.db1a_uuid(v_b->'free_item_id', 'Free item'),
          private.db1a_text(v_b->'free_item_label', 'Free item label'),
          p_actor, p_actor)
        on conflict (offer_version_id, tier) do update set
          benefit_kind = excluded.benefit_kind, percent_bps = excluded.percent_bps,
          amount_minor = excluded.amount_minor, currency_code = excluded.currency_code,
          buy_quantity = excluded.buy_quantity, reward_quantity = excluded.reward_quantity,
          get_discount_bps = excluded.get_discount_bps, free_item_id = excluded.free_item_id,
          free_item_label = excluded.free_item_label, updated_by = excluded.updated_by;
      exception
        when check_violation or numeric_value_out_of_range or invalid_text_representation then
          raise exception 'The % benefit does not have the fields its kind needs, or a value is out of range', v_tier
            using errcode = '22023';
      end;
    end loop;
  end if;

  -- Tier consistency now, not at commit, so the caller gets a stable error.
  perform private.m1_assert_benefit_tiers(p_version.id);
end $function$
;
CREATE OR REPLACE FUNCTION private.db1a_offer_issues(p_offer_version_id uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_version public.offer_versions;
  v_side text;
  v_issues text[] := '{}';
begin
  select v.* into v_version from public.offer_versions v where v.id = p_offer_version_id;
  if v_version.id is null then
    return array['offer_version_not_found'];
  end if;
  select o.market_side into v_side from public.offers o where o.id = v_version.offer_id;
  if coalesce(btrim(v_version.title), '') = '' then
    v_issues := array_append(v_issues, 'title_missing');
  end if;
  if coalesce(btrim(v_version.summary), '') = '' then
    v_issues := array_append(v_issues, 'summary_missing');
  end if;
  if coalesce(btrim(v_version.terms), '') = '' then
    v_issues := array_append(v_issues, 'terms_missing');
  end if;
  -- CLAUDE-5: Pets-side offers need redemption instructions, as the legacy publish does.
  if v_side = 'pets' and coalesce(btrim(v_version.redemption_instructions), '') = '' then
    v_issues := array_append(v_issues, 'redemption_instructions_missing');
  end if;
  if v_version.ends_at is not null and v_version.ends_at <= now() then
    v_issues := array_append(v_issues, 'offer_ended');
  end if;
  return v_issues || private.m1_offer_version_structure_issues(p_offer_version_id);
end $function$
;
CREATE OR REPLACE FUNCTION private.db1a_offer_projection(p_offer_version_id uuid)
 RETURNS TABLE(offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text, market_side text, title text, summary text, details text, terms text, redemption_instructions text, disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamp with time zone, ends_at timestamp with time zone, published_at timestamp with time zone, scope_kind text, scope_group_name text, scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb, per_guardian_limit integer, per_pet_limit integer, availability_limit integer, event_id uuid, event_title text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select o.id, v.id, v.version_number, o.organization_id, g.public_name,
    o.market_side, v.title, v.summary, v.details, v.terms, v.redemption_instructions,
    v.disclosure, v.source_url, o.image_path,
    array(select ol.applicability from public.offer_locations ol where ol.offer_version_id = v.id order by ol.applicability),
    v.starts_at, v.ends_at, v.published_at, s.scope_kind,
    (select gr.name from public.catalog_item_group_revisions gr
      where gr.group_id = s.item_group_id and gr.revision = s.item_group_revision),
    array(select ir.display_name from public.offer_version_scope_items si
          join public.catalog_item_revisions ir on ir.item_id = si.item_id and ir.revision = si.item_revision
          where si.offer_version_id = v.id order by ir.display_name, si.item_id),
    p.reward_form,
    private.db1a_benefit_json(v.id, 'standard'),
    private.db1a_benefit_json(v.id, 'certified'),
    v.per_user_limit, v.per_pet_limit, v.availability_limit,
    v.event_id,
    (select e.title from public.events e where e.id = v.event_id)
  from public.offer_versions v
  join public.offers o on o.id = v.offer_id
  join public.organizations g on g.id = o.organization_id
  left join public.offer_version_scopes s on s.offer_version_id = v.id
  left join public.offer_version_benefit_policies p on p.offer_version_id = v.id
  where v.id = p_offer_version_id
$function$
;
CREATE OR REPLACE FUNCTION private.db1a_start_revision_core(p_offer_id uuid)
 RETURNS TABLE(offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_open public.offer_versions;
  v_live public.offer_versions;
  v_new public.offer_versions;
  v_binding public.offers;
  v_scope public.offer_version_scopes;
  v_form text;
  v_n integer;
begin
  v_offer := private.db1a_lock_offer_for_writer(p_offer_id);
  if v_offer.status = 'expired' then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  select v.* into v_open from public.offer_versions v
  where v.offer_id = v_offer.id and v.status = 'draft' and v.published_at is null
  order by v.version_number desc limit 1;
  if v_open.id is not null then
    return query select v_open.id, v_open.version_number, v_open.draft_revision, false;
    return;
  end if;
  select v.* into v_live from public.offer_versions v where v.id = v_offer.current_version_id for update;
  select o.* into v_binding from public.offers o where o.id = v_offer.id;
  select coalesce(max(v.version_number), 0) + 1 into v_n from public.offer_versions v where v.offer_id = v_offer.id;

  insert into public.offer_versions(offer_id, version_number, title, summary, details, terms, starts_at, ends_at,
    availability_limit, status, created_by, eligibility_kind, claim_window_days, per_user_limit, per_pet_limit,
    redemption_instructions, source_url, disclosure)
  values (v_offer.id, v_n, v_live.title, v_live.summary, v_live.details, v_live.terms, v_live.starts_at, v_live.ends_at,
    v_live.availability_limit, 'draft', v_uid, v_live.eligibility_kind, v_live.claim_window_days, v_live.per_user_limit,
    v_live.per_pet_limit, v_live.redemption_instructions, v_live.source_url, v_live.disclosure)
  returning * into v_new;
  insert into public.offer_locations(offer_version_id, organization_location_id, applicability)
  select v_new.id, l.organization_location_id, l.applicability from public.offer_locations l where l.offer_version_id = v_live.id;

  -- Copy the scope. A group that was retired or needs reconnection is not
  -- copied (the business chooses the scope again); retired items are left out.
  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = v_live.id;
  if v_scope.offer_version_id is not null
     and (v_scope.scope_kind <> 'group' or private.m1_group_scope_state(v_live.id) = 'connected') then
    insert into public.offer_version_scopes(offer_version_id, offer_id, organization_id, market_side, scope_kind,
                                            item_group_id, created_by, updated_by)
    values (v_new.id, v_offer.id, v_binding.organization_id, v_binding.market_side, v_scope.scope_kind,
            v_scope.item_group_id, v_uid, v_uid);
    insert into public.offer_version_scope_items(offer_version_id, item_id, organization_id, market_side, created_by)
    select v_new.id, si.item_id, v_binding.organization_id, v_binding.market_side, v_uid
    from public.offer_version_scope_items si join public.catalog_items i on i.id = si.item_id
    where si.offer_version_id = v_live.id and i.status <> 'retired';
  end if;

  select p.reward_form into v_form from public.offer_version_benefit_policies p where p.offer_version_id = v_live.id;
  if v_form is not null then
    insert into public.offer_version_benefit_policies(offer_version_id, offer_id, organization_id, market_side,
                                                      reward_form, created_by, updated_by)
    values (v_new.id, v_offer.id, v_binding.organization_id, v_binding.market_side, v_form, v_uid, v_uid);
    insert into public.offer_version_benefits(offer_version_id, organization_id, market_side, tier, benefit_kind,
      percent_bps, amount_minor, currency_code, buy_quantity, reward_quantity, get_discount_bps,
      free_item_id, free_item_label, created_by, updated_by)
    select v_new.id, b.organization_id, b.market_side, b.tier, b.benefit_kind, b.percent_bps, b.amount_minor,
      b.currency_code, b.buy_quantity, b.reward_quantity, b.get_discount_bps, b.free_item_id, b.free_item_label, v_uid, v_uid
    from public.offer_version_benefits b
    left join public.catalog_items i on i.id = b.free_item_id
    where b.offer_version_id = v_live.id and (b.free_item_id is null or i.status <> 'retired');
  end if;
  -- A copy that dropped a retired free item may break a doubled pair; the
  -- business then edits the tiers. The deferred tier check still runs at commit.
  begin
    perform private.m1_assert_benefit_tiers(v_new.id);
  exception when check_violation then
    delete from public.offer_version_benefits b where b.offer_version_id = v_new.id;
  end;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.start_revision', 'offer', v_offer.id, 'success',
          jsonb_build_object('version_id', v_new.id, 'from_version_id', v_live.id));
  return query select v_new.id, v_new.version_number, v_new.draft_revision, true;
end $function$
;
CREATE OR REPLACE FUNCTION private.m1_guard_bound_offer_version()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_ignore text[];
begin
  -- R3b: every offer has a side, so every version follows the structured lifecycle.
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.published_at is not null then
      raise exception 'A bound offer gets new versions as drafts; publish them through the lifecycle' using errcode = '42501';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.offer_id is distinct from old.offer_id then
    raise exception 'A version cannot move into or out of a bound offer' using errcode = '42501';
  end if;

  if old.status = 'draft' and old.published_at is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    -- Publication time is server-owned.
    if new.published_at is not null then
      new.published_at := now();
    end if;
    -- A change to the draft's own terms invalidates the merchant acknowledgement.
    if (to_jsonb(new) - array['status','published_at']) is distinct from (to_jsonb(old) - array['status','published_at']) then
      perform private.m1_touch_benefit_policy(old.id);
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'A published version of a bound offer cannot be deleted' using errcode = '42501';
  end if;
  if old.published_at is null and new.published_at is not null then
    new.published_at := now();
  end if;
  -- R3: a removed event clears the link (ON DELETE SET NULL); nothing else may change.
  v_ignore := array['status','published_at'];
  if old.event_id is not null and new.event_id is null
     and not exists (select 1 from public.events e where e.id = old.event_id) then
    v_ignore := array_append(v_ignore, 'event_id');
  end if;
  if (to_jsonb(new) - v_ignore) is distinct from (to_jsonb(old) - v_ignore)
     or new.status = 'draft'
     or (old.published_at is not null and new.published_at is distinct from old.published_at) then
    raise exception 'Published terms of a bound offer version are immutable; create a new version' using errcode = '42501';
  end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION private.m1_guard_bound_version_terms_child()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_version uuid;
begin
  foreach v_version in array array[case when tg_op <> 'INSERT' then old.offer_version_id end,
                                   case when tg_op <> 'DELETE' then new.offer_version_id end] loop
    if v_version is not null and exists (
         select 1 from public.offer_versions v where v.id = v_version) then
      if not private.m1_lock_offer_version_editable(v_version) then
        raise exception 'Terms of a published bound offer version are immutable' using errcode = '42501';
      end if;
      perform private.m1_touch_benefit_policy(v_version);
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $function$
;
CREATE OR REPLACE FUNCTION private.m1_offer_demo_state(p_offer_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(bool_or(x), false) from (
    select o.is_demo from public.offers o where o.id = p_offer_id
    union all
    select g.is_demo from public.offers o join public.organizations g on g.id = o.organization_id where o.id = p_offer_id
    union all
    select s.is_demo from public.offers o
      join public.organization_market_sides s on s.organization_id = o.organization_id and s.market_side = o.market_side
    where o.id = p_offer_id
  ) d(x)
$function$
;
CREATE OR REPLACE FUNCTION private.m1_offer_version_structure_issues(p_offer_version_id uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_issues text[] := '{}';
  v_offer_id uuid;
  v_binding public.offers;
  v_scope public.offer_version_scopes;
  v_policy public.offer_version_benefit_policies;
  v_group_state text;
begin
  select v.offer_id into v_offer_id from public.offer_versions v where v.id = p_offer_version_id;
  if v_offer_id is null then
    return array['offer_version_not_found'];
  end if;
  select o.* into v_binding from public.offers o where o.id = v_offer_id;
  if not private.organization_market_side_is_active(v_binding.organization_id, v_binding.market_side) then
    v_issues := array_append(v_issues, 'market_side_not_active');
  end if;

  select s.* into v_scope from public.offer_version_scopes s where s.offer_version_id = p_offer_version_id;
  if v_scope.offer_version_id is null then
    v_issues := array_append(v_issues, 'scope_missing');
  elsif v_scope.scope_kind = 'items' then
    if not exists (select 1 from public.offer_version_scope_items si where si.offer_version_id = p_offer_version_id) then
      v_issues := array_append(v_issues, 'scope_items_empty');
    elsif exists (select 1 from public.offer_version_scope_items si
                  join public.catalog_items i on i.id = si.item_id
                  where si.offer_version_id = p_offer_version_id and i.status <> 'active') then
      v_issues := array_append(v_issues, 'scope_item_not_active');
    end if;
  elsif v_scope.scope_kind = 'group' then
    v_group_state := private.m1_group_scope_state(p_offer_version_id);
    if v_group_state = 'group_retired' then
      v_issues := array_append(v_issues, 'scope_group_retired');
    elsif v_group_state = 'reconnection_required' then
      v_issues := array_append(v_issues, 'scope_group_reconnection_required');
    end if;
    if not exists (select 1 from public.catalog_items i
                   where i.item_group_id = v_scope.item_group_id and i.status = 'active') then
      v_issues := array_append(v_issues, 'scope_group_has_no_active_items');
    end if;
  end if;

  select p.* into v_policy from public.offer_version_benefit_policies p where p.offer_version_id = p_offer_version_id;
  if v_policy.offer_version_id is null then
    v_issues := array_append(v_issues, 'benefit_policy_missing');
  else
    if not exists (select 1 from public.offer_version_benefits b
                   where b.offer_version_id = p_offer_version_id and b.tier = 'certified') then
      v_issues := array_append(v_issues, 'certified_benefit_missing');
    end if;
    if v_policy.reward_form in ('doubled','greater_value')
       and not exists (select 1 from public.offer_version_benefits b
                       where b.offer_version_id = p_offer_version_id and b.tier = 'standard') then
      v_issues := array_append(v_issues, 'standard_benefit_missing');
    end if;
    if exists (select 1 from public.offer_version_benefits b join public.catalog_items i on i.id = b.free_item_id
               where b.offer_version_id = p_offer_version_id and i.status <> 'active') then
      v_issues := array_append(v_issues, 'free_item_not_active');
    end if;
    -- Any change to benefits, scope or the draft's terms clears the
    -- acknowledgement in the same transaction (R1), so absence is the test.
    if v_policy.merchant_terms_acknowledged_at is null then
      v_issues := array_append(v_issues, 'merchant_terms_not_acknowledged');
    end if;
  end if;
  return v_issues;
end $function$
;
CREATE OR REPLACE FUNCTION public.public_structured_offers(p_organization_id uuid DEFAULT NULL::uuid, p_market_side text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text, market_side text, title text, summary text, details text, terms text, redemption_instructions text, disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamp with time zone, ends_at timestamp with time zone, published_at timestamp with time zone, scope_kind text, scope_group_name text, scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb, per_guardian_limit integer, per_pet_limit integer, availability_limit integer, event_id uuid, event_title text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.*
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
  order by v.published_at desc, o.id
$function$
;
CREATE OR REPLACE FUNCTION public.set_structured_offer_status(p_offer_id uuid, p_action text, p_reason text DEFAULT NULL::text)
 RETURNS TABLE(offer_status text, changed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_live public.offer_versions;
  v_target text;
  v_version_status text;
  v_side text;
begin
  v_offer := private.db1a_lock_offer_for_writer(p_offer_id);
  if p_action is null or p_action not in ('pause','resume','end') then
    raise exception 'Action must be pause, resume or end' using errcode = '22023';
  end if;
  if p_reason is not null and char_length(btrim(p_reason)) > 500 then
    raise exception 'The reason is at most 500 characters' using errcode = '22023';
  end if;
  select v.* into v_live from public.offer_versions v where v.id = v_offer.current_version_id for update;
  v_target := case p_action when 'pause' then 'suspended' when 'resume' then 'active' else 'expired' end;
  if v_offer.status::text = v_target then
    return query select v_target, false;
    return;
  end if;
  if v_offer.status = 'expired' then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  if p_action = 'pause' and v_offer.status <> 'active' then
    raise exception 'Only a live offer can be paused' using errcode = '23514';
  end if;
  if p_action = 'resume' then
    if v_offer.status <> 'suspended' then
      raise exception 'Only a paused offer can be resumed' using errcode = '23514';
    end if;
    if v_live.ends_at is not null and v_live.ends_at <= now() then
      raise exception 'This offer has ended' using errcode = '23514';
    end if;
    select o.market_side into v_side from public.offers o where o.id = v_offer.id;
    if not private.organization_market_side_is_active(v_offer.organization_id, v_side) then
      raise exception 'The organization is not active on this market side' using errcode = '23514';
    end if;
  end if;
  if v_live.published_at is not null then
    v_version_status := case p_action
      when 'pause' then 'paused'
      when 'end' then 'expired'
      else case when v_live.starts_at is not null and v_live.starts_at > now() then 'scheduled' else 'published' end
    end;
    update public.offer_versions v set status = v_version_status where v.id = v_live.id;
  end if;
  update public.offers o set status = v_target::public.record_status,
    suspended_at = case when p_action = 'pause' then now() when p_action = 'resume' then null else o.suspended_at end,
    updated_at = now()
  where o.id = v_offer.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.' || p_action, 'offer', v_offer.id, 'success',
          jsonb_build_object('version_id', v_live.id, 'reason', nullif(btrim(p_reason), '')));
  return query select v_target, true;
end $function$
;

-------------------------------------------------------------------------------
-- 5. Retire the side table and the legacy channel
-------------------------------------------------------------------------------
drop table public.offer_market_sides;
drop function private.m1_guard_offer_market_side();
drop function private.db1a_is_structured_offer(uuid);

drop function private.market_sides_for_channel(public.market_channel);
drop function private.legacy_channel_for_market_side(text);

create or replace function private.k2_guard_market_side_reference() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.code is distinct from old.code then
    raise exception 'Market side codes are immutable' using errcode = '42501';
  end if;
  return new;
end $$;

alter table public.offers drop column channel;
alter table public.market_sides drop column legacy_channel;
drop type public.market_channel;

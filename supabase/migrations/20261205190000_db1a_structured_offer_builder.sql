-- DB-1 A (#253, #311): structured offer builder operations and the public
-- structured-offer list. Owner-approved milestone (#325, 2026-12-05).
--
-- Builds on the M1 structures (offer side binding, version scope, benefit
-- policy and tiers) and their N1 guards, which stay the enforcement layer for
-- every writer. This migration adds the only client writers of those tables.
--
-- Compatibility (#355 CLAUDE-1, CLAUDE-3, CLAUDE-4):
--   * legacy offers and the legacy offer commands are unchanged for them;
--   * a structured offer takes its side from the existing insert-only
--     offer_market_sides row, written in the same transaction as the offer;
--     the offers table gets no market_side column until the demo rebaseline;
--   * the legacy revise, state and duplicate commands refuse structured
--     offers; structured offers are not in public_active_offers and cannot be
--     claimed until the claim packet.
-- Not here: certified eligibility, any claim operation, any savings figure.
-- Lock order in every writer: offers row, then version row, then the side
-- (k2_lock_market_side inside the M1 guards), then scope, policy, benefits.

-------------------------------------------------------------------------------
-- 1. Additive columns
-------------------------------------------------------------------------------
-- Optimistic-concurrency token for structured drafts. Legacy writers never
-- change it; the M1 bound-version guard freezes it with the published terms.
alter table public.offer_versions add column draft_revision integer not null default 0
  constraint offer_versions_draft_revision_check check (draft_revision >= 0);

-- Idempotent creation: a structured offer remembers the client request id.
alter table public.offer_market_sides
  add column client_request_id uuid,
  add column request_hash text,
  add constraint offer_market_sides_request_shape check ((client_request_id is null) = (request_hash is null)),
  add constraint offer_market_sides_org_request_key unique (organization_id, client_request_id);

-------------------------------------------------------------------------------
-- 2. Private helpers
-------------------------------------------------------------------------------
create function private.db1a_is_structured_offer(p_offer_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.offer_market_sides b where b.offer_id = p_offer_id)
$$;
revoke all on function private.db1a_is_structured_offer(uuid) from public, anon, authenticated;

-- CLAUDE-4: the legacy commands refuse structured offers.
create function private.db1a_refuse_structured_offer(p_offer_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if private.db1a_is_structured_offer(p_offer_id) then
    raise exception 'This offer uses the structured offer builder' using errcode = '23514';
  end if;
end $$;
revoke all on function private.db1a_refuse_structured_offer(uuid) from public, anon, authenticated;

-- Locks and returns a structured offer the caller may write. One answer for
-- "missing", "not yours" and "not structured" so other tenants' ids stay hidden.
create function private.db1a_lock_offer_for_writer(p_offer_id uuid) returns public.offers
language plpgsql set search_path = '' as $$
declare
  v_offer public.offers;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select o.* into v_offer from public.offers o where o.id = p_offer_id for update;
  if v_offer.id is null
     or not private.db1a_is_structured_offer(v_offer.id)
     or not private.can_manage_org(v_offer.organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations g where g.id = v_offer.organization_id and g.status = 'active') then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  return v_offer;
end $$;
revoke all on function private.db1a_lock_offer_for_writer(uuid) from public, anon, authenticated;

-- Locks a structured draft version (offer row first) and checks the revision.
create function private.db1a_lock_draft(p_offer_version_id uuid, p_expected_revision integer)
returns public.offer_versions
language plpgsql set search_path = '' as $$
declare
  v_offer_id uuid;
  v_version public.offer_versions;
begin
  select v.offer_id into v_offer_id from public.offer_versions v where v.id = p_offer_version_id;
  if v_offer_id is null then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  perform private.db1a_lock_offer_for_writer(v_offer_id);
  select v.* into v_version from public.offer_versions v where v.id = p_offer_version_id for update;
  if v_version.status <> 'draft' or v_version.published_at is not null then
    raise exception 'Only a draft version can be changed' using errcode = '23514';
  end if;
  if p_expected_revision is null then
    raise exception 'A change states the draft revision it read' using errcode = '22023';
  end if;
  if p_expected_revision <> v_version.draft_revision then
    raise exception 'The draft changed since it was read' using errcode = '40001';
  end if;
  return v_version;
end $$;
revoke all on function private.db1a_lock_draft(uuid, integer) from public, anon, authenticated;

create function private.db1a_uuid(p_value jsonb, p_label text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'string' or (p_value #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception '% must be an id', p_label using errcode = '22023';
  end if;
  return (p_value #>> '{}')::uuid;
end $$;
revoke all on function private.db1a_uuid(jsonb, text) from public, anon, authenticated;

create function private.db1a_int(p_value jsonb, p_label text) returns bigint
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}') !~ '^-?[0-9]{1,15}$' then
    raise exception '% must be a whole number', p_label using errcode = '22023';
  end if;
  return (p_value #>> '{}')::bigint;
end $$;
revoke all on function private.db1a_int(jsonb, text) from public, anon, authenticated;

create function private.db1a_text(p_value jsonb, p_label text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_value) <> 'string' then
    raise exception '% must be text', p_label using errcode = '22023';
  end if;
  return nullif(btrim(p_value #>> '{}'), '');
end $$;
revoke all on function private.db1a_text(jsonb, text) from public, anon, authenticated;

create function private.db1a_time(p_value jsonb, p_label text) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_text text := private.db1a_text(p_value, p_label);
begin
  if v_text is null then
    return null;
  end if;
  begin
    return v_text::timestamptz;
  exception when others then
    raise exception '% must be a date and time', p_label using errcode = '22023';
  end;
end $$;
revoke all on function private.db1a_time(jsonb, text) from public, anon, authenticated;

-- Publish-time issues: the M1 structure rule plus the version's own terms.
create function private.db1a_offer_issues(p_offer_version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_version public.offer_versions;
  v_side text;
  v_issues text[] := '{}';
begin
  select v.* into v_version from public.offer_versions v where v.id = p_offer_version_id;
  if v_version.id is null then
    return array['offer_version_not_found'];
  end if;
  select b.market_side into v_side from public.offer_market_sides b where b.offer_id = v_version.offer_id;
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
end $$;
revoke all on function private.db1a_offer_issues(uuid) from public, anon, authenticated;

create function private.db1a_benefit_json(p_offer_version_id uuid, p_tier text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'kind', b.benefit_kind,
    'percent_bps', b.percent_bps,
    'amount_minor', b.amount_minor,
    'currency_code', b.currency_code,
    'buy_quantity', b.buy_quantity,
    'reward_quantity', b.reward_quantity,
    'get_discount_bps', b.get_discount_bps,
    'free_item_label', coalesce(r.display_name, b.free_item_label))
  from public.offer_version_benefits b
  left join public.catalog_item_revisions r on r.item_id = b.free_item_id and r.revision = b.free_item_revision
  where b.offer_version_id = p_offer_version_id and b.tier = p_tier
$$;
revoke all on function private.db1a_benefit_json(uuid, text) from public, anon, authenticated;

-- The public shape of one version. Names come from the catalog revisions the
-- version was written against, so published terms read as published.
create function private.db1a_offer_projection(p_offer_version_id uuid)
returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb)
language sql stable set search_path = '' as $$
  select o.id, v.id, v.version_number, o.organization_id, g.public_name,
    b.market_side, v.title, v.summary, v.details, v.terms, v.redemption_instructions,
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
    private.db1a_benefit_json(v.id, 'certified')
  from public.offer_versions v
  join public.offers o on o.id = v.offer_id
  join public.organizations g on g.id = o.organization_id
  join public.offer_market_sides b on b.offer_id = o.id
  left join public.offer_version_scopes s on s.offer_version_id = v.id
  left join public.offer_version_benefit_policies p on p.offer_version_id = v.id
  where v.id = p_offer_version_id
$$;
revoke all on function private.db1a_offer_projection(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Draft writer (shared by create, save and revision copies)
-------------------------------------------------------------------------------
create function private.db1a_apply_draft(p_version public.offer_versions, p_draft jsonb, p_actor uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  v_binding public.offer_market_sides;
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
                     'ends_at','destination_url','applicability','scope','reward_form','benefits') then
      raise exception 'Unknown draft field: %', v_key using errcode = '22023';
    end if;
  end loop;
  select b.* into v_binding from public.offer_market_sides b where b.offer_id = p_version.offer_id;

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
end $$;
revoke all on function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-- Bumps the draft revision. Any change to a bound draft clears the merchant
-- acknowledgement through the M1 guards.
create function private.db1a_bump_draft(p_offer_version_id uuid) returns integer
language plpgsql set search_path = '' as $$
declare
  v_revision integer;
begin
  update public.offer_versions v set draft_revision = v.draft_revision + 1
  where v.id = p_offer_version_id returning v.draft_revision into v_revision;
  return v_revision;
end $$;
revoke all on function private.db1a_bump_draft(uuid) from public, anon, authenticated;

-- Keeps the offer row's display copy in step with a never-published draft.
create function private.db1a_mirror_unpublished(p_offer_version_id uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.offers o set title = v.title, summary = v.summary, details = v.details,
    destination_url = v.source_url, starts_at = v.starts_at, expires_at = v.ends_at, updated_at = now()
  from public.offer_versions v
  where v.id = p_offer_version_id and o.id = v.offer_id and o.current_version_id = v.id and o.published_at is null;
end $$;
revoke all on function private.db1a_mirror_unpublished(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Builder operations
-------------------------------------------------------------------------------
create function public.create_structured_offer(
  p_organization_id uuid,
  p_market_side text,
  p_draft jsonb default '{}'::jsonb,
  p_request_id uuid default null
) returns table(offer_id uuid, offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_hash text;
  v_existing public.offer_market_sides;
  v_channel public.market_channel;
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
  select s.legacy_channel into v_channel from public.market_sides s where s.code = p_market_side;
  if v_channel is null then
    raise exception 'Market side must be pets or people' using errcode = '22023';
  end if;
  if p_request_id is not null then
    v_hash := md5(jsonb_build_object('side', p_market_side, 'draft', coalesce(p_draft, '{}'::jsonb))::text);
    -- Serialize retries of the same request id.
    perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text || p_request_id::text, 0));
    select b.* into v_existing from public.offer_market_sides b
    where b.organization_id = p_organization_id and b.client_request_id = p_request_id;
    if found then
      if v_existing.request_hash <> v_hash then
        raise exception 'Request id was already used with different details' using errcode = '22023';
      end if;
      return query
        select v.offer_id, v.id, v.version_number, v.draft_revision, false
        from public.offer_versions v where v.offer_id = v_existing.offer_id
        order by v.version_number limit 1;
      return;
    end if;
  end if;
  if not private.organization_market_side_is_active(p_organization_id, p_market_side) then
    raise exception 'The organization is not active on this market side' using errcode = '23514';
  end if;

  insert into public.offers(id, organization_id, created_by, channel, title, summary, category, classification, status)
  values (v_offer, p_organization_id, v_uid, v_channel, '', '', 'General', 'partner_published', 'draft');
  -- CLAUDE-1: the side is fixed here, in the same transaction, and never changes.
  insert into public.offer_market_sides(offer_id, organization_id, market_side, legacy_channel, bound_by,
                                        client_request_id, request_hash)
  values (v_offer, p_organization_id, p_market_side, v_channel, v_uid, p_request_id, v_hash);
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
end $$;
revoke all on function public.create_structured_offer(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.create_structured_offer(uuid, text, jsonb, uuid) to authenticated;

create function public.save_structured_offer_draft(
  p_offer_version_id uuid,
  p_expected_revision integer,
  p_draft jsonb
) returns table(draft_revision integer, issues text[])
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_version public.offer_versions;
  v_revision integer;
begin
  v_version := private.db1a_lock_draft(p_offer_version_id, p_expected_revision);
  if p_draft is null then
    raise exception 'A save sends at least one draft field' using errcode = '22023';
  end if;
  perform private.db1a_apply_draft(v_version, p_draft, v_uid);
  v_revision := private.db1a_bump_draft(v_version.id);
  perform private.db1a_mirror_unpublished(v_version.id);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.save_draft', 'offer', v_version.offer_id, 'success',
          jsonb_build_object('version_id', v_version.id, 'draft_revision', v_revision,
                             'fields', (select jsonb_agg(k) from jsonb_object_keys(p_draft) k)));
  return query select v_revision, private.db1a_offer_issues(v_version.id);
end $$;
revoke all on function public.save_structured_offer_draft(uuid, integer, jsonb) from public, anon;
grant execute on function public.save_structured_offer_draft(uuid, integer, jsonb) to authenticated;

create function public.acknowledge_structured_offer_terms(
  p_offer_version_id uuid,
  p_expected_revision integer
) returns table(draft_revision integer, acknowledged_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_version public.offer_versions;
  v_issues text[];
  v_revision integer;
  v_at timestamptz;
begin
  v_version := private.db1a_lock_draft(p_offer_version_id, p_expected_revision);
  -- CLAUDE-5: the acknowledgement is the last step.
  v_issues := array_remove(private.db1a_offer_issues(v_version.id), 'merchant_terms_not_acknowledged');
  if cardinality(v_issues) > 0 then
    raise exception 'Finish the offer before acknowledging the terms'
      using errcode = '23514', detail = array_to_string(v_issues, ',');
  end if;
  v_revision := private.db1a_bump_draft(v_version.id);
  update public.offer_version_benefit_policies p
  set merchant_terms_acknowledged_at = now(), merchant_terms_acknowledged_by = v_uid, updated_by = v_uid
  where p.offer_version_id = v_version.id
  returning p.merchant_terms_acknowledged_at into v_at;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.acknowledge_terms', 'offer', v_version.offer_id, 'success',
          jsonb_build_object('version_id', v_version.id, 'draft_revision', v_revision));
  return query select v_revision, v_at;
end $$;
revoke all on function public.acknowledge_structured_offer_terms(uuid, integer) from public, anon;
grant execute on function public.acknowledge_structured_offer_terms(uuid, integer) to authenticated;

create function public.preview_structured_offer(p_offer_version_id uuid)
returns table(ready boolean, issues text[], offer jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_issues text[];
begin
  if (select auth.uid()) is null or not exists (
       select 1 from public.offer_versions v join public.offers o on o.id = v.offer_id
       where v.id = p_offer_version_id
         and private.db1a_is_structured_offer(o.id)
         and private.can_manage_org(o.organization_id, array['owner','administrator','publisher','member'])) then
    raise exception 'Offer not found or not authorized' using errcode = '42501';
  end if;
  v_issues := private.db1a_offer_issues(p_offer_version_id);
  return query select cardinality(v_issues) = 0, v_issues,
    (select to_jsonb(p) from private.db1a_offer_projection(p_offer_version_id) p);
end $$;
revoke all on function public.preview_structured_offer(uuid) from public, anon;
grant execute on function public.preview_structured_offer(uuid) to authenticated;

create function public.publish_structured_offer(
  p_offer_version_id uuid,
  p_expected_revision integer
) returns table(offer_id uuid, offer_version_id uuid, version_number integer, version_status text, published_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_version public.offer_versions;
  v_offer public.offers;
  v_issues text[];
  v_status text;
  v_published timestamptz;
begin
  v_version := private.db1a_lock_draft(p_offer_version_id, p_expected_revision);
  select o.* into v_offer from public.offers o where o.id = v_version.offer_id;
  if v_offer.status = 'expired' then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  v_issues := private.db1a_offer_issues(v_version.id);
  if cardinality(v_issues) > 0 then
    raise exception 'The offer is not ready to publish' using errcode = '23514', detail = array_to_string(v_issues, ',');
  end if;
  v_status := case when v_version.starts_at is not null and v_version.starts_at > now() then 'scheduled' else 'published' end;
  -- CLAUDE-5: the previous live version is archived; published versions never change terms.
  update public.offer_versions v set status = 'archived'
  where v.offer_id = v_offer.id and v.id <> v_version.id and v.status in ('published','scheduled','paused');
  update public.offer_versions v set status = v_status, published_at = now()
  where v.id = v_version.id returning v.published_at into v_published;
  update public.offers o set current_version_id = v_version.id, status = 'active',
    published_at = coalesce(o.published_at, v_published), suspended_at = null,
    title = v_version.title, summary = v_version.summary, details = v_version.details,
    destination_url = v_version.source_url, starts_at = v_version.starts_at, expires_at = v_version.ends_at,
    updated_at = now()
  where o.id = v_offer.id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'structured_offer.publish', 'offer', v_offer.id, 'success',
          jsonb_build_object('version_id', v_version.id, 'version_number', v_version.version_number, 'status', v_status));
  return query select v_offer.id, v_version.id, v_version.version_number, v_status, v_published;
end $$;
revoke all on function public.publish_structured_offer(uuid, integer) from public, anon;
grant execute on function public.publish_structured_offer(uuid, integer) to authenticated;

create function public.start_structured_offer_revision(p_offer_id uuid)
returns table(offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_offer public.offers;
  v_open public.offer_versions;
  v_live public.offer_versions;
  v_new public.offer_versions;
  v_binding public.offer_market_sides;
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
  select b.* into v_binding from public.offer_market_sides b where b.offer_id = v_offer.id;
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
end $$;
revoke all on function public.start_structured_offer_revision(uuid) from public, anon;
grant execute on function public.start_structured_offer_revision(uuid) to authenticated;

create function public.set_structured_offer_status(
  p_offer_id uuid,
  p_action text,
  p_reason text default null
) returns table(offer_status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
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
    select b.market_side into v_side from public.offer_market_sides b where b.offer_id = v_offer.id;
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
end $$;
revoke all on function public.set_structured_offer_status(uuid, text, text) from public, anon;
grant execute on function public.set_structured_offer_status(uuid, text, text) to authenticated;

-------------------------------------------------------------------------------
-- 5. Public structured-offer list (CLAUDE-2): published, current, non-demo
-------------------------------------------------------------------------------
create function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb)
language sql stable security definer set search_path = '' as $$
  select p.*
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  join public.offer_market_sides b on b.offer_id = o.id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(b.organization_id, b.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or b.market_side = p_market_side)
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text) from public;
grant execute on function public.public_structured_offers(uuid, text) to anon, authenticated;

-------------------------------------------------------------------------------
-- 6. Legacy compatibility (CLAUDE-3, CLAUDE-4)
-------------------------------------------------------------------------------
-- Structured offers cannot be claimed through the legacy claim until the claim
-- packet. Server writers (the future claim operation) are not affected.
create function private.db1a_refuse_structured_claim(p_offer_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if private.db1a_is_structured_offer(p_offer_id) then
    raise exception 'Structured offers open for claims in a later release' using errcode = '23514';
  end if;
end $$;
revoke all on function private.db1a_refuse_structured_claim(uuid) from public, anon, authenticated;

-- claim_offer: unchanged from 20260910033000 apart from one line after the
-- claimability check.
create or replace function public.claim_offer(p_offer_id uuid, p_pet_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(claim_id uuid, redeem_code text, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.offers;
  v public.offer_versions;
  c uuid:=gen_random_uuid();
  t uuid:=gen_random_uuid();
  raw text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  exp timestamptz;
  used integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into o from public.offers where id=p_offer_id for update;
  if o.id is null then
    raise exception 'Offer is not claimable';
  end if;

  if o.classification in ('public_program','community') then
    raise exception 'Public programs and community resources are accessed through their official source';
  end if;

  select * into v from public.offer_versions where id=o.current_version_id for update;
  if o.status<>'active'
     or v.status<>'published'
     or (v.starts_at is not null and v.starts_at>now())
     or (v.ends_at is not null and v.ends_at<=now()) then
    raise exception 'Offer is not claimable';
  end if;

  perform private.db1a_refuse_structured_claim(o.id);

  if p_pet_id is not null and not exists(
    select 1
    from public.guardianships g
    where g.pet_id=p_pet_id
      and g.guardian_id=auth.uid()
      and g.status='active'
  ) then
    raise exception 'Pet is not under your guardianship' using errcode='42501';
  end if;

  select count(*) into used
  from public.offer_claims
  where offer_version_id=v.id and status in ('claimed','reserved','utilized');

  if v.availability_limit is not null and used>=v.availability_limit then
    raise exception 'Offer inventory is no longer available';
  end if;

  if v.per_user_limit is not null and (
    select count(*)
    from public.offer_claims
    where offer_version_id=v.id
      and guardian_id=auth.uid()
      and status<>'cancelled'
  )>=v.per_user_limit then
    raise exception 'Per-user claim limit reached';
  end if;

  if p_pet_id is not null and v.per_pet_limit is not null and (
    select count(*)
    from public.offer_claims
    where offer_version_id=v.id
      and pet_id=p_pet_id
      and status<>'cancelled'
  )>=v.per_pet_limit then
    raise exception 'Per-pet claim limit reached';
  end if;

  exp:=least(now()+make_interval(days=>v.claim_window_days),coalesce(v.ends_at,'infinity'));

  insert into private.secure_tokens(
    id,purpose,token_digest,target_type,target_id,expires_at,created_by
  ) values(
    t,'guardian_redemption',encode(extensions.digest(raw,'sha256'),'hex'),
    'offer_claim',c,exp,auth.uid()
  );

  insert into public.offer_claims(
    id,offer_id,offer_version_id,guardian_id,pet_id,status,expires_at,token_id
  ) values(
    c,o.id,v.id,auth.uid(),p_pet_id,'claimed',exp,t
  );

  insert into private.audit_events(actor_id,action,target_type,target_id,outcome)
  values(auth.uid(),'offer.claim','offer_claim',c,'success');

  return query select c,raw,exp;
end
$function$;

-- The legacy list leaves structured offers out (one added condition; the rest
-- of the body is unchanged from 20260916070000).
create or replace function public.public_active_offers(p_organization_id uuid default null::uuid, p_channel public.market_channel default null::public.market_channel, p_event_id uuid default null::uuid)
 returns table(offer_id uuid, organization_id uuid, business_name text, version_id uuid, title text, summary text, details text, terms text, classification text, channel public.market_channel, category text, image_url text, destination_url text, eligibility text, last_verified_at timestamp with time zone, eligibility_kind text, starts_at timestamp with time zone, ends_at timestamp with time zone, redemption_instructions text, source_url text, disclosure text, applicability text[], event_id uuid, product_label text, cta_label text, image_urls text[], image_path text)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select
    o.id,
    o.organization_id,
    g.public_name,
    v.id,
    v.title,
    v.summary,
    v.details,
    v.terms,
    o.classification,
    o.channel,
    o.category,
    case when o.image_confirmed_at is not null then o.image_url else null end,
    o.destination_url,
    o.eligibility,
    o.last_verified_at,
    v.eligibility_kind,
    v.starts_at,
    v.ends_at,
    v.redemption_instructions,
    v.source_url,
    v.disclosure,
    array(
      select ol.applicability
      from public.offer_locations ol
      where ol.offer_version_id = v.id
      order by ol.applicability
    ),
    o.event_id,
    o.product_label,
    o.cta_label,
    o.image_urls,
    o.image_path
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  where o.status = 'active'
    and v.status = 'published'
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and o.classification not in ('internal', 'reference')
    and o.is_demo = false
    and g.is_demo = false
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_channel is null or o.channel = p_channel or o.channel = 'shared')
    and (p_event_id is null or o.event_id = p_event_id)
    and not exists (select 1 from public.offer_market_sides b where b.offer_id = o.id)
$function$;

-- The legacy edit, state and duplicate commands refuse structured offers.
-- Bodies are unchanged from their latest definitions apart from one line after
-- the manager check.
create or replace function public.revise_partner_offer(p_offer_id uuid, p_terms jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.offers; v uuid:=gen_random_uuid(); n integer; dest text; imgs text[];
begin
  o:=private.assert_offer_manager(p_offer_id);
  perform private.db1a_refuse_structured_offer(p_offer_id);
  if coalesce(trim(p_terms->>'title'),'')='' or coalesce(trim(p_terms->>'summary'),'')='' then raise exception 'Title and summary are required'; end if;
  dest := coalesce(nullif(p_terms->>'destination_url',''), nullif(p_terms->>'source_url',''));
  perform private.assert_https_or_empty('Product/store link', dest);
  imgs := coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(p_terms->'image_urls','[]'::jsonb))), array[]::text[]);
  if not private.all_https(imgs) then raise exception 'Product images must be https:// URLs'; end if;
  select coalesce(max(version_number),0)+1 into n from public.offer_versions where offer_id=p_offer_id;
  insert into public.offer_versions(id,offer_id,version_number,title,summary,details,terms,starts_at,ends_at,availability_limit,status,created_by,eligibility_kind,claim_window_days,per_user_limit,per_pet_limit,redemption_instructions,source_url,disclosure)
  values(v,p_offer_id,n,p_terms->>'title',p_terms->>'summary',p_terms->>'details',p_terms->>'terms',nullif(p_terms->>'starts_at','')::timestamptz,nullif(p_terms->>'ends_at','')::timestamptz,nullif(p_terms->>'availability_limit','')::integer,'draft',auth.uid(),coalesce(p_terms->>'eligibility_kind','all_pets'),coalesce(nullif(p_terms->>'claim_window_days','')::integer,30),nullif(p_terms->>'per_user_limit','')::integer,nullif(p_terms->>'per_pet_limit','')::integer,p_terms->>'redemption_instructions',nullif(p_terms->>'source_url',''),p_terms->>'disclosure');
  insert into public.offer_locations(offer_version_id,applicability) values(v,coalesce(p_terms->>'applicability','online'));
  update public.offers set current_version_id=v,title=p_terms->>'title',summary=p_terms->>'summary',details=p_terms->>'details',event_id=nullif(p_terms->>'event_id','')::uuid,destination_url=dest,product_label=nullif(p_terms->>'product_label',''),cta_label=nullif(p_terms->>'cta_label',''),image_urls=imgs,image_path=nullif(p_terms->>'image_path',''),channel=coalesce((p_terms->>'channel')::public.market_channel,o.channel),updated_at=now() where id=p_offer_id;
  return v;
end $function$;

create or replace function public.set_partner_offer_state(p_offer_id uuid, p_action text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.offers; v public.offer_versions; s text;
begin
  o:=private.assert_offer_manager(p_offer_id);
  perform private.db1a_refuse_structured_offer(p_offer_id);
  select * into v from public.offer_versions where id=o.current_version_id for update;
  if p_action='publish' or p_action='resume' then
    if coalesce(trim(v.title),'')='' or coalesce(trim(v.summary),'')='' or coalesce(trim(v.terms),'')='' then
      raise exception 'Title, summary, and terms are required';
    end if;
    if o.channel='pet' and coalesce(trim(v.redemption_instructions),'')='' then
      raise exception 'Redemption instructions are required for Pet offers';
    end if;
    if v.ends_at is not null and v.ends_at<=now() then raise exception 'Expired terms cannot be published'; end if;
    s:=case when v.starts_at is not null and v.starts_at>now() then 'scheduled' else 'published' end;
    update public.offer_versions set status=s,published_at=coalesce(published_at,now()) where id=v.id;
    update public.offers set status='active',published_at=coalesce(published_at,now()),suspended_at=null where id=o.id;
  elsif p_action='pause' then s:='paused'; update public.offer_versions set status=s where id=v.id; update public.offers set status='suspended',suspended_at=now() where id=o.id;
  elsif p_action='archive' then s:='archived'; update public.offer_versions set status=s where id=v.id; update public.offers set status='expired' where id=o.id;
  elsif p_action='expire' then s:='expired'; update public.offer_versions set status=s where id=v.id; update public.offers set status='expired' where id=o.id;
  else raise exception 'Unsupported offer action'; end if;
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context) values(auth.uid(),'offer.'||p_action,'offer',o.id,'success',jsonb_build_object('version_id',v.id));
  return s;
end $function$;

create or replace function public.duplicate_partner_offer(p_offer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.offers; v public.offer_versions;
begin
  o:=private.assert_offer_manager(p_offer_id); select * into v from public.offer_versions where id=o.current_version_id;
  perform private.db1a_refuse_structured_offer(p_offer_id);
  return public.create_partner_offer(o.organization_id,jsonb_build_object('title',v.title||' (copy)','summary',v.summary,'details',v.details,'terms',v.terms,'channel',o.channel,'category',o.category,'classification',o.classification,'starts_at',v.starts_at,'ends_at',v.ends_at,'availability_limit',v.availability_limit,'eligibility_kind',v.eligibility_kind,'claim_window_days',v.claim_window_days,'per_user_limit',v.per_user_limit,'per_pet_limit',v.per_pet_limit,'redemption_instructions',v.redemption_instructions,'source_url',v.source_url,'disclosure',v.disclosure,'applicability',(select ol.applicability from public.offer_locations ol where ol.offer_version_id=v.id order by ol.id limit 1),'event_id',o.event_id,'destination_url',o.destination_url,'product_label',o.product_label,'cta_label',o.cta_label,'image_urls',to_jsonb(o.image_urls)));
end $function$;


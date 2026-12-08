-- D6 (#403): every offer states its end.
--
--   * offer_versions.open_ended records an explicit "No expiration" choice. A
--     version has an end date or is open-ended, never both.
--   * The structured draft accepts `open_ended` (true or false). Choosing it
--     clears the end date; setting an end date clears it.
--   * publish_structured_offer refuses a version that has neither
--     (23514, hint end_choice_missing). The draft issue list reports the same
--     code, so the preview shows it before publishing.
--   * Published versions without an end date read as open-ended (#355
--     CLAUDE-19): they are backfilled once below.
--   * The offer projection, preview_structured_offer and
--     public_structured_offers return open_ended.
--   * Revisions copy the choice from the live version.

-------------------------------------------------------------------------------
-- 1. The choice on the version
-------------------------------------------------------------------------------
alter table public.offer_versions
  add column open_ended boolean not null default false,
  add constraint offer_versions_end_choice_check check (not (open_ended and ends_at is not null));

comment on column public.offer_versions.open_ended is
  'The business chose No expiration (D6). Never true together with ends_at. Publishing needs ends_at or open_ended.';

-- CLAUDE-19: every version that was published without an end date is
-- open-ended. Published terms are otherwise immutable, so the bound-version
-- guard steps aside for this one backfill only.
alter table public.offer_versions disable trigger offer_versions_m1_bound_terms;
update public.offer_versions v set open_ended = true
where v.published_at is not null and v.ends_at is null and not v.open_ended;
alter table public.offer_versions enable trigger offer_versions_m1_bound_terms;

-------------------------------------------------------------------------------
-- 2. The draft accepts open_ended
-------------------------------------------------------------------------------
alter function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) rename to d6_apply_draft_r3;
revoke all on function private.d6_apply_draft_r3(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-- Same contract as before, plus the optional `open_ended` key.
create function private.db1a_apply_draft(p_version public.offer_versions, p_draft jsonb, p_actor uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  v_is_object boolean := p_draft is not null and jsonb_typeof(p_draft) = 'object';
  v_open boolean;
  v_end_given boolean;
begin
  if not v_is_object then
    perform private.d6_apply_draft_r3(p_version, p_draft, p_actor);
    return;
  end if;
  v_end_given := p_draft ? 'ends_at' and private.db1a_time(p_draft->'ends_at', 'End') is not null;

  if not p_draft ? 'open_ended' then
    -- An end date replaces an earlier No expiration choice.
    if v_end_given then
      update public.offer_versions v set open_ended = false where v.id = p_version.id and v.open_ended;
    end if;
    perform private.d6_apply_draft_r3(p_version, p_draft, p_actor);
    return;
  end if;

  if jsonb_typeof(p_draft->'open_ended') not in ('boolean', 'null') then
    raise exception 'No expiration must be true or false' using errcode = '22023';
  end if;
  v_open := coalesce((p_draft->>'open_ended')::boolean, false);
  if v_open then
    if v_end_given then
      raise exception 'Choose an end date or No expiration, not both' using errcode = '22023',
        hint = 'end_choice_conflict';
    end if;
    perform private.d6_apply_draft_r3(p_version, (p_draft - 'open_ended') || '{"ends_at": null}'::jsonb, p_actor);
    update public.offer_versions v set open_ended = true where v.id = p_version.id and not v.open_ended;
  else
    update public.offer_versions v set open_ended = false where v.id = p_version.id and v.open_ended;
    perform private.d6_apply_draft_r3(p_version, p_draft - 'open_ended', p_actor);
  end if;
end $$;
revoke all on function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Issues and publish
-------------------------------------------------------------------------------
create or replace function private.db1a_offer_issues(p_offer_version_id uuid)
returns text[]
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
  -- D6: an end date, or No expiration chosen explicitly.
  if v_version.ends_at is null and not v_version.open_ended then
    v_issues := array_append(v_issues, 'end_choice_missing');
  end if;
  if v_version.ends_at is not null and v_version.ends_at <= now() then
    v_issues := array_append(v_issues, 'offer_ended');
  end if;
  return v_issues || private.m1_offer_version_structure_issues(p_offer_version_id);
end $$;
revoke all on function private.db1a_offer_issues(uuid) from public, anon, authenticated;

create or replace function public.publish_structured_offer(p_offer_version_id uuid, p_expected_revision integer)
returns table(offer_id uuid, offer_version_id uuid, version_number integer, version_status text, published_at timestamptz)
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
  -- D6: the one issue with its own message, so the business knows what to choose.
  if 'end_choice_missing' = any (v_issues) then
    raise exception 'Choose an end date or No expiration before publishing' using errcode = '23514',
      hint = 'end_choice_missing', detail = array_to_string(v_issues, ',');
  end if;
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
          jsonb_build_object('version_id', v_version.id, 'version_number', v_version.version_number, 'status', v_status,
                             'open_ended', v_version.open_ended));
  return query select v_offer.id, v_version.id, v_version.version_number, v_status, v_published;
end $$;
revoke all on function public.publish_structured_offer(uuid, integer) from public, anon;
grant execute on function public.publish_structured_offer(uuid, integer) to authenticated;

-------------------------------------------------------------------------------
-- 4. Revisions copy the choice
-------------------------------------------------------------------------------
create or replace function public.start_structured_offer_revision(p_offer_id uuid)
returns table(offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select c.* into r from private.db1a_start_revision_core(p_offer_id) c;
  if r.changed then
    perform private.r3_carry_event(p_offer_id, r.offer_version_id);
    update public.offer_versions v set open_ended = true
    from public.offers o join public.offer_versions lv on lv.id = o.current_version_id
    where o.id = p_offer_id and v.id = r.offer_version_id and lv.id <> v.id
      and lv.open_ended and v.ends_at is null and not v.open_ended;
  end if;
  return query select r.offer_version_id, r.version_number, r.draft_revision, r.changed;
end $$;
revoke all on function public.start_structured_offer_revision(uuid) from public, anon;
grant execute on function public.start_structured_offer_revision(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 5. Projection, preview and public list return open_ended
-------------------------------------------------------------------------------
drop function public.public_structured_offers(uuid, text, uuid);
drop function private.db1a_offer_projection(uuid);

create function private.db1a_offer_projection(p_offer_version_id uuid)
returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean)
language sql stable set search_path = '' as $$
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
    (select e.title from public.events e where e.id = v.event_id),
    v.open_ended
  from public.offer_versions v
  join public.offers o on o.id = v.offer_id
  join public.organizations g on g.id = o.organization_id
  left join public.offer_version_scopes s on s.offer_version_id = v.id
  left join public.offer_version_benefit_policies p on p.offer_version_id = v.id
  where v.id = p_offer_version_id
$$;
revoke all on function private.db1a_offer_projection(uuid) from public, anon, authenticated;

create function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean)
language sql stable security definer set search_path = '' as $$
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
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid) to anon;
grant execute on function public.public_structured_offers(uuid, text, uuid) to authenticated;

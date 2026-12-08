-- R3 (#253, #311 CODEX-15): link a structured offer to an event, so event
-- pages keep their offers when the legacy list (public_active_offers) is
-- retired in R3b. R3 is one founder-approved milestone on integration (#325).
--
-- * The link is part of the version's terms: draft key `event_id` (null clears
--   it), frozen with the published version, copied into revisions.
-- * Converting a legacy offer carries its legacy `offers.event_id` over.
-- * Only a published (active) event can be linked; a demo event never joins a
--   live offer.
-- * The public list and the preview show `event_id` and `event_title`, and the
--   list gains a `p_event_id` filter (existing calls keep working).
-- * If an event is ever removed (only with its business), the link clears;
--   that is the one change allowed on a frozen published version.
-- The existing writers are wrapped, not rewritten: their bodies are unchanged.

alter table public.offer_versions
  add column event_id uuid references public.events(id) on delete set null;
create index offer_versions_event_idx on public.offer_versions(event_id) where event_id is not null;

-------------------------------------------------------------------------------
-- 1. Frozen versions: allow only "event removed, link cleared"
-------------------------------------------------------------------------------
create or replace function private.m1_guard_bound_offer_version() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_old_bound boolean := false;
  v_new_bound boolean := false;
  v_ignore text[];
begin
  if tg_op <> 'INSERT' then
    v_old_bound := exists (select 1 from public.offer_market_sides b where b.offer_id = old.offer_id);
  end if;
  if tg_op <> 'DELETE' then
    v_new_bound := exists (select 1 from public.offer_market_sides b where b.offer_id = new.offer_id);
  end if;
  if not v_old_bound and not v_new_bound then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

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
end $$;

-------------------------------------------------------------------------------
-- 2. Event checks and the draft key
-------------------------------------------------------------------------------
-- Returns the event id a version may link to, or raises.
create function private.r3_checked_event(p_offer_id uuid, p_event_id uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_event public.events;
begin
  if p_event_id is null then
    return null;
  end if;
  select e.* into v_event from public.events e where e.id = p_event_id;
  if v_event.id is null or v_event.status <> 'active' then
    raise exception 'Event not found or not published' using errcode = '23503';
  end if;
  if v_event.is_demo and not private.m1_offer_demo_state(p_offer_id) then
    raise exception 'A demo event cannot be linked to a live offer' using errcode = '23514';
  end if;
  return v_event.id;
end $$;
revoke all on function private.r3_checked_event(uuid, uuid) from public, anon, authenticated;

alter function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) rename to db1a_apply_draft_core;

-- Same contract as before, plus the optional `event_id` key.
create function private.db1a_apply_draft(p_version public.offer_versions, p_draft jsonb, p_actor uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  v_event uuid;
begin
  if p_draft is not null and jsonb_typeof(p_draft) = 'object' and p_draft ? 'event_id' then
    v_event := private.r3_checked_event(p_version.offer_id, private.db1a_uuid(p_draft->'event_id', 'Event'));
    update public.offer_versions v set event_id = v_event
    where v.id = p_version.id and v.event_id is distinct from v_event;
    perform private.db1a_apply_draft_core(p_version, p_draft - 'event_id', p_actor);
  else
    perform private.db1a_apply_draft_core(p_version, p_draft, p_actor);
  end if;
end $$;
revoke all on function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) from public, anon, authenticated;
revoke all on function private.db1a_apply_draft_core(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Revisions and conversions carry the link
-------------------------------------------------------------------------------
-- Fills an empty draft link from the live version, or from the legacy offer.
create function private.r3_carry_event(p_offer_id uuid, p_version_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_event uuid;
begin
  select coalesce(lv.event_id, o.event_id) into v_event
  from public.offers o left join public.offer_versions lv on lv.id = o.current_version_id and lv.id <> p_version_id
  where o.id = p_offer_id;
  if v_event is null
     or not exists (select 1 from public.events e where e.id = v_event and e.status = 'active')
     or ((select e.is_demo from public.events e where e.id = v_event) and not private.m1_offer_demo_state(p_offer_id)) then
    return;
  end if;
  update public.offer_versions v set event_id = v_event
  where v.id = p_version_id and v.event_id is null and v.status = 'draft' and v.published_at is null;
end $$;
revoke all on function private.r3_carry_event(uuid, uuid) from public, anon, authenticated;

alter function public.start_structured_offer_revision(uuid) rename to db1a_start_revision_core;
alter function public.db1a_start_revision_core(uuid) set schema private;
revoke all on function private.db1a_start_revision_core(uuid) from public, anon, authenticated;

create function public.start_structured_offer_revision(p_offer_id uuid)
returns table(offer_version_id uuid, version_number integer, draft_revision integer, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select c.* into r from private.db1a_start_revision_core(p_offer_id) c;
  if r.changed then
    perform private.r3_carry_event(p_offer_id, r.offer_version_id);
  end if;
  return query select r.offer_version_id, r.version_number, r.draft_revision, r.changed;
end $$;
revoke all on function public.start_structured_offer_revision(uuid) from public, anon;
grant execute on function public.start_structured_offer_revision(uuid) to authenticated;

alter function public.convert_legacy_offer(uuid, text) rename to r3_convert_legacy_offer_core;
alter function public.r3_convert_legacy_offer_core(uuid, text) set schema private;
revoke all on function private.r3_convert_legacy_offer_core(uuid, text) from public, anon, authenticated;

create function public.convert_legacy_offer(p_offer_id uuid, p_market_side text)
returns table(offer_id uuid, offer_version_id uuid, version_number integer, draft_revision integer)
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  select c.* into r from private.r3_convert_legacy_offer_core(p_offer_id, p_market_side) c;
  perform private.r3_carry_event(p_offer_id, r.offer_version_id);
  return query select r.offer_id, r.offer_version_id, r.version_number, r.draft_revision;
end $$;
revoke all on function public.convert_legacy_offer(uuid, text) from public, anon;
grant execute on function public.convert_legacy_offer(uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- 4. Projection and public list: event_id, event_title, p_event_id
-------------------------------------------------------------------------------
drop function public.public_structured_offers(uuid, text);
drop function private.db1a_offer_projection(uuid);

create function private.db1a_offer_projection(p_offer_version_id uuid)
returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text)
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
    private.db1a_benefit_json(v.id, 'certified'),
    v.per_user_limit, v.per_pet_limit, v.availability_limit,
    v.event_id,
    (select e.title from public.events e where e.id = v.event_id)
  from public.offer_versions v
  join public.offers o on o.id = v.offer_id
  join public.organizations g on g.id = o.organization_id
  join public.offer_market_sides b on b.offer_id = o.id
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
  event_id uuid, event_title text)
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
    and (p_event_id is null or v.event_id = p_event_id)
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid) to anon;
grant execute on function public.public_structured_offers(uuid, text, uuid) to authenticated;

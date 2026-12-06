-- DB-1 A follow-up (#253, #311): claim limits as business options on the offer
-- form. Owner answer on #355 (2026-12-05, in chat): "businesses should be able
-- to set this as an option on the offer form".
--
-- * New optional draft fields: per_guardian_limit, per_pet_limit and
--   availability_limit (whole numbers >= 1; empty = no limit). They are stored
--   in the existing offer_versions columns (per_user_limit, per_pet_limit,
--   availability_limit), freeze with the published version, are copied into
--   revisions, and are enforced by the claim (legacy and R3).
-- * The public list and the preview show them (three new columns).
-- The function bodies below are copied from 20261205190000 with only these additions.

create or replace function private.db1a_apply_draft(p_version public.offer_versions, p_draft jsonb, p_actor uuid)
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
                     'ends_at','destination_url','applicability','scope','reward_form','benefits',
                     'per_guardian_limit','per_pet_limit','availability_limit') then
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
end $$;

drop function public.public_structured_offers(uuid, text);
drop function private.db1a_offer_projection(uuid);

create function private.db1a_offer_projection(p_offer_version_id uuid)
returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer)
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
    v.per_user_limit, v.per_pet_limit, v.availability_limit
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
  p_market_side text default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer)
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

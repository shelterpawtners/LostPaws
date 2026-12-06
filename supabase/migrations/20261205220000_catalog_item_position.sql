-- Persisted catalog item order (#253, resolves #355 CODEX-1). Founder-approved
-- 2026-12-06 on #325: "catalog item position field ... merged after the R2
-- cut", so it is not part of R2.
--
-- * `catalog_items.sort_order` orders items inside one list: one group, or the
--   business's ungrouped items on one side. Lists read in
--   (sort_order, display_name, id) order.
-- * Order is presentation only. Changing it does not bump the item revision,
--   so claim-time evidence and published offer terms are unaffected (the K2
--   guard already treats a change outside the revisioned fields as no change).
-- * A new item, or an item moved to another group, goes to the end of its
--   list. `reorder_catalog_items` sets a whole list at once.

alter table public.catalog_items
  add column sort_order integer not null default 0 check (sort_order between 0 and 10000);

comment on column public.catalog_items.sort_order is
  'Position inside its list (one group, or the ungrouped items of one business side). Presentation only: not revisioned. Written by the server on insert or group move, and by reorder_catalog_items.';

-- Existing items keep the order they are shown in today (by name).
with ranked as (
  select i.id, (row_number() over (
           partition by i.organization_id, i.market_side, i.item_group_id
           order by i.display_name, i.id) - 1)::integer as pos
  from public.catalog_items i
)
update public.catalog_items i set sort_order = least(r.pos, 10000)
from ranked r where r.id = i.id and i.sort_order is distinct from least(r.pos, 10000);

create index catalog_items_list_order_idx
  on public.catalog_items(organization_id, market_side, item_group_id, sort_order);

-- New items and group moves go to the end of their list. Runs before the K2
-- guard (trigger names sort "catalog_items_append" < "catalog_items_guard").
create function private.catpos_append_to_list() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.item_group_id is distinct from old.item_group_id then
    select least(coalesce(max(i.sort_order) + 1, 0), 10000) into new.sort_order
    from public.catalog_items i
    where i.organization_id = new.organization_id and i.market_side = new.market_side
      and i.item_group_id is not distinct from new.item_group_id
      and i.id <> new.id;
  end if;
  return new;
end $$;
revoke all on function private.catpos_append_to_list() from public, anon, authenticated;

create trigger catalog_items_append before insert or update of item_group_id on public.catalog_items
  for each row execute function private.catpos_append_to_list();

-- Sets the order of one list. p_item_ids lists every draft and active item in
-- that list exactly once; retired items keep their relative order after them.
-- A list that changed since it was read is refused, so concurrent edits never
-- silently lose an item.
create function public.reorder_catalog_items(
  p_organization_id uuid,
  p_market_side text,
  p_item_group_id uuid,
  p_item_ids uuid[]
) returns table(item_id uuid, sort_order integer)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_expected uuid[];
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_market_side is null or p_market_side not in ('pets', 'people') then
    raise exception 'Market side must be pets or people' using errcode = '22023';
  end if;
  -- One answer for "missing", "not yours" and "not on that side".
  if not private.can_manage_org(p_organization_id, array['owner','administrator','publisher'])
     or not exists (select 1 from public.organizations o where o.id = p_organization_id and o.status = 'active')
     or not exists (select 1 from public.organization_market_sides s
                    where s.organization_id = p_organization_id and s.market_side = p_market_side) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if p_item_ids is null or cardinality(p_item_ids) > 1000 or array_position(p_item_ids, null) is not null then
    raise exception 'List up to 1000 item ids, without empty entries' using errcode = '22023';
  end if;
  if (select count(distinct x) from unnest(p_item_ids) x) <> cardinality(p_item_ids) then
    raise exception 'Each item appears once' using errcode = '22023';
  end if;
  if p_item_group_id is not null and not exists (
       select 1 from public.catalog_item_groups g
       where g.id = p_item_group_id and g.organization_id = p_organization_id and g.market_side = p_market_side) then
    raise exception 'Catalog group not found for this organization and side' using errcode = '23503';
  end if;

  -- Lock the whole list in id order, then compare it with what the caller read.
  perform 1 from public.catalog_items i
  where i.organization_id = p_organization_id and i.market_side = p_market_side
    and i.item_group_id is not distinct from p_item_group_id
  order by i.id for update;
  select coalesce(array_agg(i.id order by i.id), '{}') into v_expected from public.catalog_items i
  where i.organization_id = p_organization_id and i.market_side = p_market_side
    and i.item_group_id is not distinct from p_item_group_id and i.status <> 'retired';
  if v_expected <> (select coalesce(array_agg(x order by x), '{}') from unnest(p_item_ids) x) then
    raise exception 'The list changed since it was read; reload it and try again' using errcode = '40001';
  end if;

  update public.catalog_items i set sort_order = least(o.pos, 10000)
  from (
    select x.id, (x.n - 1)::integer as pos from unnest(p_item_ids) with ordinality as x(id, n)
    union all
    select r.id, (cardinality(p_item_ids) + row_number() over (order by r.sort_order, r.display_name, r.id) - 1)::integer
    from public.catalog_items r
    where r.organization_id = p_organization_id and r.market_side = p_market_side
      and r.item_group_id is not distinct from p_item_group_id and r.status = 'retired'
  ) o
  where i.id = o.id and i.sort_order is distinct from least(o.pos, 10000);

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'catalog_item.reorder', 'organization', p_organization_id, 'success',
          jsonb_build_object('market_side', p_market_side, 'item_group_id', p_item_group_id,
                             'item_count', cardinality(p_item_ids)));
  return query
    select i.id, i.sort_order from public.catalog_items i
    where i.organization_id = p_organization_id and i.market_side = p_market_side
      and i.item_group_id is not distinct from p_item_group_id
    order by i.sort_order, i.display_name, i.id;
end $$;
revoke all on function public.reorder_catalog_items(uuid, text, uuid, uuid[]) from public, anon;
grant execute on function public.reorder_catalog_items(uuid, text, uuid, uuid[]) to authenticated;

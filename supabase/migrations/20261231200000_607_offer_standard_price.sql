-- 607: every new or edited offer states the current standard price, so a
-- Guardian knows what to expect to pay (owner decision, 2026-12-30).
--
--   * USD integer minor units. For one item or service it is that price; for
--     anything wider it is a typical purchase the business offers as an example.
--   * Publishing needs it. Offers already published are not touched; their next
--     edit needs it.
--   * No savings totals are stored or added up.
--
-- Rollback: drop public.offer_standard_prices; drop private.db1a_apply_draft and
-- private.db1a_offer_issues and rename private.pc_apply_draft_d6 and
-- private.pc_offer_issues_d6 back; restore start_structured_offer_revision from
-- 20261206130000; drop the column.

alter table public.offer_versions add column standard_price_minor bigint
  constraint offer_versions_standard_price_check
  check (standard_price_minor between 1 and 100000000);
comment on column public.offer_versions.standard_price_minor is
  'Current standard price before the discount, USD minor units, as the business states it.';

-------------------------------------------------------------------------------
-- 1. The draft accepts standard_price_minor
-------------------------------------------------------------------------------
alter function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) rename to pc_apply_draft_d6;
revoke all on function private.pc_apply_draft_d6(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-- Same contract as before, plus the optional `standard_price_minor` key.
create function private.db1a_apply_draft(p_version public.offer_versions, p_draft jsonb, p_actor uuid)
returns void
language plpgsql set search_path = '' as $$
declare
  v_price bigint;
begin
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or not p_draft ? 'standard_price_minor' then
    perform private.pc_apply_draft_d6(p_version, p_draft, p_actor);
    return;
  end if;
  v_price := private.db1a_int(p_draft->'standard_price_minor', 'Standard price');
  if v_price not between 1 and 100000000 then
    raise exception 'Standard price must be from $0.01 to $1,000,000' using errcode = '22023';
  end if;
  update public.offer_versions v set standard_price_minor = v_price
  where v.id = p_version.id and v.standard_price_minor is distinct from v_price;
  perform private.pc_apply_draft_d6(p_version, p_draft - 'standard_price_minor', p_actor);
end $$;
revoke all on function private.db1a_apply_draft(public.offer_versions, jsonb, uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Publishing needs it
-------------------------------------------------------------------------------
alter function private.db1a_offer_issues(uuid) rename to pc_offer_issues_d6;
revoke all on function private.pc_offer_issues_d6(uuid) from public, anon, authenticated;

create function private.db1a_offer_issues(p_offer_version_id uuid) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[] := private.pc_offer_issues_d6(p_offer_version_id);
begin
  if exists (select 1 from public.offer_versions v
             where v.id = p_offer_version_id and v.standard_price_minor is null) then
    v_issues := array_append(v_issues, 'standard_price_missing');
  end if;
  return v_issues;
end $$;
revoke all on function private.db1a_offer_issues(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Revisions copy it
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
    update public.offer_versions v set standard_price_minor = lv.standard_price_minor
    from public.offers o join public.offer_versions lv on lv.id = o.current_version_id
    where o.id = p_offer_id and v.id = r.offer_version_id and lv.id <> v.id;
  end if;
  return query select r.offer_version_id, r.version_number, r.draft_revision, r.changed;
end $$;
revoke all on function public.start_structured_offer_revision(uuid) from public, anon;
grant execute on function public.start_structured_offer_revision(uuid) to authenticated;

-------------------------------------------------------------------------------
-- 4. Public read, for offers a Guardian can see now
-------------------------------------------------------------------------------
-- Visibility is public_structured_offers': this adds no offer to it. The price
-- is an example unless the offer covers exactly one item, or gives a free item.
create function public.offer_standard_prices(p_offer_ids uuid[])
returns table(offer_id uuid, standard_price_minor bigint, is_example boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if cardinality(p_offer_ids) > 200 then
    raise exception 'Ask for at most 200 offers' using errcode = '22023';
  end if;
  return query
  select p.offer_id, v.standard_price_minor,
         coalesce(p.certified_benefit->>'kind', '') <> 'free_item'
         and not (coalesce(p.scope_kind, '') = 'items' and cardinality(p.scope_item_names) = 1)
  from public.public_structured_offers() p
  join public.offer_versions v on v.id = p.offer_version_id
  where p.offer_id = any (p_offer_ids) and v.standard_price_minor is not null;
end $$;
revoke all on function public.offer_standard_prices(uuid[]) from public;
grant execute on function public.offer_standard_prices(uuid[]) to anon, authenticated;

-------------------------------------------------------------------------------
-- 5. The business's preview carries the price
-------------------------------------------------------------------------------
-- Same body as 20261206100200; offer gains standard_price_minor.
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
    (select to_jsonb(p) || jsonb_build_object('standard_price_minor', v.standard_price_minor)
     from private.db1a_offer_projection(p_offer_version_id) p
     join public.offer_versions v on v.id = p_offer_version_id);
end $$;

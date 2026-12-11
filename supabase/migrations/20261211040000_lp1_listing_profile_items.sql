-- LP-1 (#543): how to adopt, ways to help and where to follow, on each public
-- directory listing page. Owner-approved 2026-12-11 (#543).
--
--   * One row per item. Each item belongs to a section (adopt, help, follow),
--     has a fixed kind so the page controls the label, and carries short text,
--     an https link, or both.
--   * Every item records the public page it was read from and when it was
--     checked, so the page can show both next to the section.
--   * Clients never touch the table. The public read uses the same visibility
--     rule as public_directory_listing. Only a platform administrator writes,
--     and a write replaces the listing's whole set and leaves an audit event.
--   * Text may not use the words an unclaimed page must avoid
--     (docs/data/SHELTER-PRELOAD-ROYAL-OAK.md).
-- No data is loaded by this migration.

create table public.directory_listing_profile_items (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.organization_directory_listings(id) on delete cascade,
  section_code text not null check (section_code in ('adopt', 'help', 'follow')),
  item_kind text not null,
  text_value text check (text_value is null or char_length(btrim(text_value)) between 1 and 280),
  url text check (url is null or (url ~* '^https://' and char_length(url) <= 2000)),
  sort_order smallint not null default 0 check (sort_order between 0 and 99),
  source_url text not null check (source_url ~* '^https://' and char_length(source_url) <= 2000),
  checked_at timestamptz not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  constraint directory_listing_profile_items_kind check (
    (section_code = 'adopt' and item_kind in ('hours', 'appointment', 'fee', 'includes', 'requirements', 'apply', 'pets'))
    or (section_code = 'help' and item_kind in ('donate', 'wishlist', 'volunteer', 'foster', 'pantry', 'business'))
    or (section_code = 'follow' and item_kind in ('facebook', 'instagram', 'tiktok', 'x', 'youtube'))),
  constraint directory_listing_profile_items_content check (text_value is not null or url is not null),
  constraint directory_listing_profile_items_follow_link check (section_code <> 'follow' or url is not null)
);
create index directory_listing_profile_items_listing_idx
  on public.directory_listing_profile_items(listing_id, section_code, sort_order);

alter table public.directory_listing_profile_items enable row level security;
revoke all on table public.directory_listing_profile_items from anon, authenticated;
-- data-api-private: public.directory_listing_profile_items (read through public_directory_listing_profile; written through set_directory_listing_profile)

-- Public read: the listing's items while the listing itself is public.
create function public.public_directory_listing_profile(p_listing_id uuid)
returns table(section_code text, item_kind text, text_value text, url text, sort_order smallint,
              source_url text, checked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.section_code, i.item_kind, i.text_value, i.url, i.sort_order, i.source_url, i.checked_at
  from public.directory_listing_profile_items i
  join public.organization_directory_listings l on l.id = i.listing_id
  where i.listing_id = p_listing_id
    and l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
    and l.is_demo = false
  order by case i.section_code when 'adopt' then 1 when 'help' then 2 else 3 end, i.sort_order, i.item_kind
$$;
revoke all on function public.public_directory_listing_profile(uuid) from public;
grant execute on function public.public_directory_listing_profile(uuid) to anon, authenticated;

-- Admin write: replace the listing's whole set. p_items is a JSON array of
-- {section_code, item_kind, text_value?, url?, sort_order?, source_url, checked_at}.
-- An empty array clears the profile.
create function public.set_directory_listing_profile(p_listing_id uuid, p_items jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_count integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Profile items must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 60 then
    raise exception 'A listing profile holds at most 60 items' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organization_directory_listings where id = p_listing_id) then
    raise exception 'Unknown listing' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where coalesce(e->>'text_value', '') ~* '\m(partner|partners|member|members|joined|participating|certified|verified|approved|endorsed)\M'
  ) then
    raise exception 'Profile text may not describe the organization as joined or endorsed' using errcode = '22023';
  end if;

  delete from public.directory_listing_profile_items where listing_id = p_listing_id;
  insert into public.directory_listing_profile_items(
    listing_id, section_code, item_kind, text_value, url, sort_order, source_url, checked_at, created_by)
  select p_listing_id, e->>'section_code', e->>'item_kind', nullif(btrim(e->>'text_value'), ''),
         nullif(btrim(e->>'url'), ''), coalesce((e->>'sort_order')::smallint, 0), btrim(e->>'source_url'),
         (e->>'checked_at')::timestamptz, v_uid
  from jsonb_array_elements(p_items) e;
  get diagnostics v_count = row_count;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'directory_listing.profile_set', 'organization_directory_listing', p_listing_id, 'success',
          jsonb_build_object('items', v_count));
  return v_count;
end
$$;
revoke all on function public.set_directory_listing_profile(uuid, jsonb) from public;
grant execute on function public.set_directory_listing_profile(uuid, jsonb) to authenticated;

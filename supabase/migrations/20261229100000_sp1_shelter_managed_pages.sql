-- SP-1 (#513): shelters provide and approve their own directory page content.
-- Owner-approved 2026-12-29 (#513).
--
--   * One row per claimed listing holds a private draft and the published copy.
--     Nothing is public until an owner, administrator or publisher of the
--     organization approves it; approvals are append-only.
--   * Only a claimed shelter or rescue has a page, and a suspended, rejected or
--     expired organization can neither edit nor show it.
--   * A platform administrator's takedown holds until it is released. A listing
--     that stops being claimed, or changes organization, loses its live page.
--   * Clients never touch the tables; every read and write is an RPC.
--   * Numbers, space, intake and urgency expire after the publish date.
--   * Images live in one private bucket. The public can fetch a file only while
--     the published page names it, and cannot create a lasting link to it. A
--     published file cannot be swapped, and an approved name cannot be reused.
-- No data is loaded by this migration. No third-party pet feed is read.

create table public.directory_listing_pages (
  listing_id uuid primary key references public.organization_directory_listings(id) on delete cascade,
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  draft_updated_at timestamptz not null default now(),
  draft_updated_by uuid not null references public.profiles(id),
  published_at timestamptz,
  published_by uuid references public.profiles(id),
  held_at timestamptz,
  held_by uuid references public.profiles(id),
  constraint directory_listing_pages_published check ((published is null) = (published_at is null))
);
alter table public.directory_listing_pages enable row level security;
revoke all on table public.directory_listing_pages from anon, authenticated;
-- data-api-private: public.directory_listing_pages (read and written through the directory_listing_page RPCs)

create table public.directory_listing_page_approvals (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.organization_directory_listings(id) on delete restrict,
  approved_by uuid not null references public.profiles(id),
  approved_at timestamptz not null default now(),
  statement text not null,
  content jsonb not null
);
create index directory_listing_page_approvals_listing_idx
  on public.directory_listing_page_approvals(listing_id, approved_at desc);
alter table public.directory_listing_page_approvals enable row level security;
revoke all on table public.directory_listing_page_approvals from anon, authenticated;
-- data-api-private: public.directory_listing_page_approvals (append-only record written by publish_directory_listing_page)
create trigger directory_listing_page_approvals_immutable
  before update or delete on public.directory_listing_page_approvals
  for each row execute function private.block_all_mutation();

-- The organization whose page may be edited and shown: a claimed shelter or
-- rescue in good standing.
create function private.sp1_page_org(p_listing_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.organization_id from public.organization_directory_listings l
  join public.organizations o on o.id = l.organization_id
  where l.id = p_listing_id and l.listing_status = 'claimed'
    and l.organization_type_code in ('shelter', 'rescue')
    and o.status not in ('suspended', 'rejected', 'expired')
$$;
revoke all on function private.sp1_page_org(uuid) from public, anon, authenticated;

-- Who may edit it: an active owner, administrator or publisher.
create function private.sp1_manages_listing(p_listing_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = private.sp1_page_org(p_listing_id)
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and m.role in ('owner', 'administrator', 'publisher'))
$$;
revoke all on function private.sp1_manages_listing(uuid) from public, anon;
grant execute on function private.sp1_manages_listing(uuid) to authenticated;

-- Every string in the page, at any depth, stays short; links are https; image
-- paths stay inside this listing's folder.
create function private.sp1_check_content(p_listing_id uuid, p_content jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_key text;
begin
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'Page content must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_content::text) > 60000 then
    raise exception 'This page holds too much text' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_content) loop
    if v_key not in ('brand', 'about', 'posts', 'status', 'pets', 'needs', 'dropoff', 'links', 'adoption') then
      raise exception 'Unknown page section: %', v_key using errcode = '22023';
    end if;
    if jsonb_typeof(p_content->v_key) <> (case when v_key in ('posts', 'pets', 'needs') then 'array' else 'object' end) then
      raise exception 'Page section % has the wrong shape', v_key using errcode = '22023';
    end if;
  end loop;
  if exists (select 1 from jsonb_each(p_content) s
             cross join lateral jsonb_array_elements(case when jsonb_typeof(s.value) = 'array' then s.value else '[]' end) e
             where jsonb_typeof(e) <> 'object') then
    raise exception 'Every post, pet and need must be a JSON object' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p_content->'links', '{}')) k
             where k not in ('adopt', 'apply', 'donate', 'wishlist', 'foster', 'volunteer', 'facebook', 'instagram')) then
    raise exception 'Unknown link' using errcode = '22023';
  end if;
  if coalesce(jsonb_array_length(p_content->'posts'), 0) > 10
     or coalesce(jsonb_array_length(p_content->'pets'), 0) > 24
     or coalesce(jsonb_array_length(p_content->'needs'), 0) > 30 then
    raise exception 'Too many items: at most 10 posts, 24 pets and 30 needs' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_path_query(p_content, 'strict $.**') v
             where jsonb_typeof(v) = 'string' and char_length(v #>> '{}') > 2000) then
    raise exception 'A text field is longer than 2,000 characters' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_path_query(p_content, 'strict $.**.link') v
             where jsonb_typeof(v) <> 'string' or (v #>> '{}') !~* '^https://')
     or exists (select 1 from jsonb_each(coalesce(p_content->'links', '{}')) e
             where jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~* '^https://') then
    raise exception 'Links must start with https://' using errcode = '22023';
  end if;
  if exists (
    select 1 from (
      select v from jsonb_path_query(p_content, 'strict $.**.photo') v
      union all select v from jsonb_path_query(p_content, 'lax $.brand.logo') v
      union all select v from jsonb_path_query(p_content, 'lax $.brand.cover') v) i
    where jsonb_typeof(i.v) <> 'string'
       or (i.v #>> '{}') !~ ('^' || p_listing_id::text || '/[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$')) then
    raise exception 'Images must be uploaded to this page' using errcode = '22023';
  end if;
  if p_content #>> '{brand,color}' is not null and p_content #>> '{brand,color}' !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Brand colour must look like #1a2b3c' using errcode = '22023';
  end if;
end $$;
revoke all on function private.sp1_check_content(uuid, jsonb) from public, anon, authenticated;

-- Manager (or platform administrator) read of the draft and the live copy. A
-- claimed listing with no row yet returns one empty row.
create function public.directory_listing_page_draft(p_listing_id uuid)
returns table(draft jsonb, published jsonb, draft_updated_at timestamptz, published_at timestamptz, held_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.sp1_manages_listing(p_listing_id) or private.is_platform_admin()) then
    raise exception 'Only this organization can see its draft' using errcode = '42501';
  end if;
  return query
    select coalesce(p.draft, '{}'::jsonb), p.published, p.draft_updated_at, p.published_at, p.held_at
    from (select p_listing_id as id) x
    left join public.directory_listing_pages p on p.listing_id = x.id;
end $$;
revoke all on function public.directory_listing_page_draft(uuid) from public, anon;
grant execute on function public.directory_listing_page_draft(uuid) to authenticated;

-- Saves over the draft the caller loaded. p_expected is that draft's stamp, or
-- null for a first save, so a colleague's newer work is never overwritten.
create function public.save_directory_listing_page_draft(
  p_listing_id uuid, p_content jsonb, p_expected timestamptz default null)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz := clock_timestamp();
begin
  if not private.sp1_manages_listing(p_listing_id) then
    raise exception 'Only this organization can edit its page' using errcode = '42501';
  end if;
  perform private.sp1_check_content(p_listing_id, p_content);
  insert into public.directory_listing_pages as d(listing_id, draft, draft_updated_at, draft_updated_by)
  values (p_listing_id, p_content, v_at, (select auth.uid()))
  on conflict (listing_id) do update
    set draft = excluded.draft, draft_updated_at = v_at, draft_updated_by = excluded.draft_updated_by
    where d.draft_updated_at = p_expected;
  if not found then
    raise exception 'Someone else changed this draft. Reload to see their changes.' using errcode = '40001';
  end if;
  return v_at;
end $$;
revoke all on function public.save_directory_listing_page_draft(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.save_directory_listing_page_draft(uuid, jsonb, timestamptz) to authenticated;

-- Publishes the saved draft. The caller names the draft they reviewed, so a
-- colleague's later edit is never published unseen.
create function public.publish_directory_listing_page(
  p_listing_id uuid, p_draft_updated_at timestamptz, p_confirmed boolean)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_page public.directory_listing_pages;
  v_at timestamptz := clock_timestamp();
  v_statement text := 'I am authorized to speak for this organization, we have the right to share every item on this page, and what it says is current.';
begin
  if not private.sp1_manages_listing(p_listing_id) then
    raise exception 'Only this organization can publish its page' using errcode = '42501';
  end if;
  if p_confirmed is not true then
    raise exception 'Confirm the statement before publishing' using errcode = '22023';
  end if;
  select * into v_page from public.directory_listing_pages where listing_id = p_listing_id for update;
  if not found or v_page.draft_updated_at is distinct from p_draft_updated_at then
    raise exception 'The draft changed. Reload and review it again.' using errcode = '40001';
  end if;
  if v_page.held_at is not null then
    raise exception 'ShelterPawtners has taken this page down. Contact us before publishing again.' using errcode = '42501';
  end if;
  update public.directory_listing_pages
    set published = v_page.draft, published_at = v_at, published_by = v_uid
    where listing_id = p_listing_id;
  insert into public.directory_listing_page_approvals(listing_id, approved_by, approved_at, statement, content)
  values (p_listing_id, v_uid, v_at, v_statement, v_page.draft);
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'directory_listing.page_publish', 'organization_directory_listing', p_listing_id, 'success', '{}');
  return v_at;
end $$;
revoke all on function public.publish_directory_listing_page(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.publish_directory_listing_page(uuid, timestamptz, boolean) to authenticated;

-- Takes the public page down. The draft and the approval record stay. A
-- platform administrator's takedown also holds it until released.
create function public.withdraw_directory_listing_page(p_listing_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := private.is_platform_admin();
  v_manages boolean := private.sp1_manages_listing(p_listing_id);
  v_hold boolean;
begin
  if not (v_manages or v_admin) then
    raise exception 'Only this organization can unpublish its page' using errcode = '42501';
  end if;
  v_hold := v_admin and not v_manages;
  update public.directory_listing_pages
    set published = null, published_at = null, published_by = null,
        held_at = case when v_hold then now() else held_at end,
        held_by = case when v_hold then (select auth.uid()) else held_by end
    where listing_id = p_listing_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values ((select auth.uid()), 'directory_listing.page_withdraw', 'organization_directory_listing', p_listing_id,
          'success', jsonb_build_object('held', v_hold));
end $$;
revoke all on function public.withdraw_directory_listing_page(uuid) from public, anon;
grant execute on function public.withdraw_directory_listing_page(uuid) to authenticated;

create function public.release_directory_listing_page_hold(p_listing_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
begin
  update public.directory_listing_pages set held_at = null, held_by = null where listing_id = p_listing_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'directory_listing.page_release', 'organization_directory_listing', p_listing_id, 'success', '{}');
end $$;
revoke all on function public.release_directory_listing_page_hold(uuid) from public, anon;
grant execute on function public.release_directory_listing_page_hold(uuid) to authenticated;

-- A listing that stops being claimed, or moves to another organization, loses
-- its live page. A new organization never inherits the old draft.
create function private.sp1_listing_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.organization_id is distinct from new.organization_id then
    delete from public.directory_listing_pages where listing_id = new.id;
  elsif new.listing_status <> 'claimed' then
    update public.directory_listing_pages
      set published = null, published_at = null, published_by = null
      where listing_id = new.id;
  end if;
  return new;
end $$;
revoke all on function private.sp1_listing_changed() from public, anon, authenticated;
create trigger organization_directory_listings_page_reset
  after update of listing_status, organization_id on public.organization_directory_listings
  for each row when (old.organization_id is not null)
  execute function private.sp1_listing_changed();

-- Public read. Stale facts are removed here, not only hidden by the page:
-- space after 7 days, the rest of the status and urgent marks after 14, needs
-- after 90.
create function public.public_directory_listing_page(p_listing_id uuid)
returns table(content jsonb, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select
    case
      when p.published_at < now() - interval '90 days' then p.published - 'status' - 'needs'
      when p.published_at < now() - interval '14 days' then
        (p.published - 'status') || case when p.published ? 'needs' then jsonb_build_object('needs',
          coalesce((select jsonb_agg(n - 'priority') from jsonb_array_elements(p.published->'needs') n), '[]'::jsonb))
          else '{}'::jsonb end
      when p.published_at < now() - interval '7 days' and p.published ? 'status' then
        jsonb_set(p.published, '{status}', (p.published->'status') - 'dog_space' - 'cat_space')
      else p.published
    end,
    p.published_at
  from public.directory_listing_pages p
  join public.organization_directory_listings l on l.id = p.listing_id
  where p.listing_id = p_listing_id and p.published is not null
    and private.sp1_page_org(p.listing_id) is not null and l.is_demo = false
$$;
revoke all on function public.public_directory_listing_page(uuid) from public;
grant execute on function public.public_directory_listing_page(uuid) to anon, authenticated;

-------------------------------------------------------------------------------
-- Images
-------------------------------------------------------------------------------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('shelter-page-media', 'shelter-page-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- True only while a public page names the file. In public because the signed-out
-- storage policy cannot reach the private schema; it reveals nothing else.
create function public.shelter_page_media_is_public(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.directory_listing_pages p
    join public.organization_directory_listings l on l.id = p.listing_id
    where p.listing_id::text = split_part(p_name, '/', 1)
      and private.sp1_page_org(p.listing_id) is not null and l.is_demo = false
      and exists (select 1 from jsonb_path_query(p.published, 'strict $.**') v where v = to_jsonb(p_name)))
$$;
revoke all on function public.shelter_page_media_is_public(text) from public;
grant execute on function public.shelter_page_media_is_public(text) to anon, authenticated;

create function private.sp1_manages_media(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_directory_listings l
    where l.id::text = split_part(p_name, '/', 1) and private.sp1_manages_listing(l.id))
$$;
revoke all on function private.sp1_manages_media(text) from public, anon;
grant execute on function private.sp1_manages_media(text) to authenticated;

-- A new file: in this listing's folder, a plain image name never approved
-- before, and at most 100 files a listing.
create function private.sp1_may_add_media(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.sp1_manages_media(p_name)
    and p_name ~ '^[0-9a-f-]{36}/[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$'
    and (select count(*) from storage.objects o
         where o.bucket_id = 'shelter-page-media'
           and split_part(o.name, '/', 1) = split_part(p_name, '/', 1)) < 100
    and not exists (
      select 1 from public.directory_listing_page_approvals a
      where a.listing_id::text = split_part(p_name, '/', 1)
        and exists (select 1 from jsonb_path_query(a.content, 'strict $.**') v where v = to_jsonb(p_name)))
$$;
revoke all on function private.sp1_may_add_media(text) from public, anon;
grant execute on function private.sp1_may_add_media(text) to authenticated;

-- Signed links cannot be time-limited by a policy, so the public may only
-- fetch the file itself, which is checked on every request.
create policy shelter_page_media_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'shelter-page-media' and storage.operation() = 'storage.object.get_authenticated'
         and public.shelter_page_media_is_public(name));
create policy shelter_page_media_manager_read on storage.objects for select to authenticated
  using (bucket_id = 'shelter-page-media' and (private.sp1_manages_media(name) or private.is_platform_admin()));
create policy shelter_page_media_manager_add on storage.objects for insert to authenticated
  with check (bucket_id = 'shelter-page-media' and private.sp1_may_add_media(name));
create policy shelter_page_media_manager_remove on storage.objects for delete to authenticated
  using (bucket_id = 'shelter-page-media'
         and (private.is_platform_admin()
              or (private.sp1_manages_media(name) and not public.shelter_page_media_is_public(name))));

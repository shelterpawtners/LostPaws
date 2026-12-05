-- Converge public.set_primary_pet_media, public.reorder_pet_media and
-- public.archive_pet_media on the bodies the repository defines.
--
-- Drift found during the R1 release (2026-12-05): the hosted database still ran
-- older bodies of these three functions. Its migration history lists
-- 20260910162500, 20260910163500 and 20260910191500 as applied because the
-- history repair matched version numbers, not function bodies. The older bodies
-- lack the media_context='passport' filters and the Deal Moment branch in
-- archive_pet_media, so Deal Moments could be counted in a Passport reorder,
-- picked as the next primary Passport image, or blocked from removal by their
-- own claim owner.
--
-- The bodies below are copied unchanged from
-- 20260910191500_data_architecture_deal_moments.sql. Security definer, the empty
-- search_path and the grants are unchanged. create or replace keeps every
-- existing grant; the revoke/grant pairs only restate the repository grants.
-- A database that already runs these bodies is unaffected.

create or replace function public.set_primary_pet_media(p_media_id uuid)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_media public.pet_media;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_media
  from public.pet_media
  where id=p_media_id
    and media_context='passport'
    and media_type='image'
    and status='active'
  for update;

  if v_media.id is null then
    raise exception 'Active Passport image not found' using errcode='22023';
  end if;

  if not exists (
    select 1
    from public.guardianships g
    where g.pet_id=v_media.pet_id
      and g.guardian_id=auth.uid()
      and g.relationship='primary'
      and g.status='active'
      and g.ended_at is null
  ) then
    raise exception 'Primary Guardian authority required' using errcode='42501';
  end if;

  update public.pet_media
  set is_primary=false
  where pet_id=v_media.pet_id
    and media_context='passport'
    and status='active'
    and is_primary
    and id<>v_media.id;

  update public.pet_media set is_primary=true where id=v_media.id;

  if v_media.storage_path is not null then
    update public.pets
    set primary_photo_path=v_media.storage_path
    where id=v_media.pet_id;
  end if;

  return v_media.id;
end
$$;

revoke all on function public.set_primary_pet_media(uuid) from public,anon;
grant execute on function public.set_primary_pet_media(uuid) to authenticated;

create or replace function public.reorder_pet_media(p_pet_id uuid,p_media_ids uuid[])
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_active_count integer;
  v_supplied_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if not exists (
    select 1
    from public.guardianships g
    where g.pet_id=p_pet_id
      and g.guardian_id=auth.uid()
      and g.relationship='primary'
      and g.status='active'
      and g.ended_at is null
  ) then
    raise exception 'Primary Guardian authority required' using errcode='42501';
  end if;

  select count(*) into v_active_count
  from public.pet_media
  where pet_id=p_pet_id and media_context='passport' and status='active';

  select count(distinct x) into v_supplied_count
  from unnest(coalesce(p_media_ids,array[]::uuid[])) x;

  if v_active_count <> cardinality(coalesce(p_media_ids,array[]::uuid[]))
     or v_active_count <> v_supplied_count
     or v_active_count <> (
       select count(*) from public.pet_media m
       where m.pet_id=p_pet_id
         and m.media_context='passport'
         and m.status='active'
         and m.id=any(p_media_ids)
     ) then
    raise exception 'Media order must contain every active Passport media item exactly once' using errcode='22023';
  end if;

  update public.pet_media m
  set sort_order=(ordered.ordinality-1)::integer * 10
  from unnest(p_media_ids) with ordinality as ordered(id,ordinality)
  where m.id=ordered.id
    and m.pet_id=p_pet_id
    and m.media_context='passport'
    and m.status='active';
end
$$;

revoke all on function public.reorder_pet_media(uuid,uuid[]) from public,anon;
grant execute on function public.reorder_pet_media(uuid,uuid[]) to authenticated;

create or replace function public.archive_pet_media(p_media_id uuid)
returns table(storage_bucket text,storage_path text)
language plpgsql
security definer
set search_path=''
as $$
declare
  v_media public.pet_media;
  v_next public.pet_media;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_media
  from public.pet_media
  where id=p_media_id and status='active'
  for update;

  if v_media.id is null then
    raise exception 'Active media not found' using errcode='22023';
  end if;

  if v_media.media_context='deal_moment' then
    if v_media.created_by<>auth.uid() or not exists (
      select 1 from public.offer_claims c
      where c.id=v_media.claim_id and c.guardian_id=auth.uid()
    ) then
      raise exception 'Deal Moment owner authority required' using errcode='42501';
    end if;
  elsif not exists (
    select 1 from public.guardianships g
    where g.pet_id=v_media.pet_id
      and g.guardian_id=auth.uid()
      and g.relationship='primary'
      and g.status='active'
      and g.ended_at is null
  ) then
    raise exception 'Primary Guardian authority required' using errcode='42501';
  end if;

  update public.pet_media
  set status='archived',is_primary=false
  where id=v_media.id;

  if v_media.media_context='passport' and v_media.is_primary then
    select * into v_next
    from public.pet_media
    where pet_id=v_media.pet_id
      and media_context='passport'
      and media_type='image'
      and status='active'
    order by sort_order,created_at,id
    limit 1
    for update;

    if v_next.id is not null then
      update public.pet_media set is_primary=true where id=v_next.id;
      update public.pets
      set primary_photo_path=case
        when v_next.storage_bucket='pet-photos' then v_next.storage_path
        else null
      end
      where id=v_media.pet_id;
    else
      update public.pets set primary_photo_path=null where id=v_media.pet_id;
    end if;
  end if;

  return query select v_media.storage_bucket,v_media.storage_path;
end
$$;

revoke all on function public.archive_pet_media(uuid) from public,anon;
grant execute on function public.archive_pet_media(uuid) to authenticated;

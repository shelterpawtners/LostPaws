-- #862 packet 1: the public pet directory, switched off.
--
--   1. A master switch. Empty means off. The first opening is a reviewed SQL
--      step after owner approval; an administrator can then close and reopen it.
--   2. Settings for each pet. A Guardian can hide a pet at any time.
--   3. One rule for which pets are listed and what a listing says: first name,
--      type, city and photo. Never the pet id, breed, age, ZIP, Guardian or
--      health data.
--   4. Clean copies of the main photo in their own private bucket. A copy is
--      shown only while it matches the pet's current main photo.
--   5. The public reads, with a page limit for each caller.
--   6. Which Guardians have seen the notice.
--
-- Additive: no existing table, function or policy changes. While the switch is
-- off every public read returns nothing.
-- Rollback: drop the objects below, the two triggers and the empty bucket.

-------------------------------------------------------------------------------
-- 1. Master switch
-------------------------------------------------------------------------------
create table private.pet_directory_switch (
  id bigint generated always as identity primary key,
  is_open boolean not null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  set_by uuid references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index pet_directory_switch_set_by on private.pet_directory_switch(set_by);
alter table private.pet_directory_switch enable row level security;
revoke all on private.pet_directory_switch from public, anon, authenticated;
create trigger pet_directory_switch_append_only before update or delete on private.pet_directory_switch
  for each row execute function private.block_all_mutation();
comment on table private.pet_directory_switch is
  '#862: newest row decides; empty means off. The first opening needs owner approval, cited in reason. No API can write it.';

create function public.pet_directory_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.is_open from private.pet_directory_switch s order by s.id desc limit 1), false)
$$;

-------------------------------------------------------------------------------
-- 2. Settings for each pet
-------------------------------------------------------------------------------
create table private.pet_directory_settings (
  pet_id uuid primary key references public.pets(id) on delete cascade,
  -- Random and unrelated to the pet id, which opens the public card page.
  listing_id uuid not null unique default gen_random_uuid(),
  show_in_directory boolean not null default true,
  -- Used by the direct offer packets. Nothing reads these two yet.
  direct_offers boolean not null default true,
  offer_email boolean not null default false,
  hidden_by_admin boolean not null default false,
  -- The clean copy, and the main photo it was made from.
  photo_path text unique,
  photo_source_path text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((photo_path is null) = (photo_source_path is null)),
  check (photo_path is null or (starts_with(photo_path, listing_id::text || '/')
         and photo_path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'))
);
create index pet_directory_settings_updated_by on private.pet_directory_settings(updated_by);
alter table private.pet_directory_settings enable row level security;
revoke all on private.pet_directory_settings from public, anon, authenticated;
comment on table private.pet_directory_settings is
  '#862: directory and direct offer choices for a pet. RPCs only. listing_id is the only public identifier.';

insert into private.pet_directory_settings(pet_id) select p.id from public.pets p;

create function private.pd_new_pet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.pet_directory_settings(pet_id) values (new.id) on conflict (pet_id) do nothing;
  return null;
end $$;
create trigger pets_pet_directory after insert on public.pets
  for each row execute function private.pd_new_pet();

-- A new home starts fresh, with a new listing id and no photo. A primary
-- Guardian who already looked after this pet keeps the choices, so a hidden pet
-- never comes back because a co-Guardian became primary.
create function private.pd_new_home() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.guardianships g where g.pet_id = new.pet_id and g.id <> new.id)
     and not exists (select 1 from public.guardianships g
                     where g.pet_id = new.pet_id and g.guardian_id = new.guardian_id and g.id <> new.id) then
    update private.pet_directory_settings d
    set listing_id = gen_random_uuid(), show_in_directory = true, direct_offers = true, offer_email = false,
        photo_path = null, photo_source_path = null, updated_by = null, updated_at = clock_timestamp()
    where d.pet_id = new.pet_id;
  end if;
  return null;
end $$;
create trigger guardianships_pet_directory after insert on public.guardianships
  for each row when (new.relationship = 'primary' and new.ended_at is null)
  execute function private.pd_new_home();

-------------------------------------------------------------------------------
-- 3. What a listing says, and which pets are listed
-------------------------------------------------------------------------------
-- The first name only. A title ("Mr. Whiskers") keeps the next word. Anything
-- that does not look like a name, such as a phone number, gives null.
create function private.pd_first_name(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case when x.shown ~ '^[[:alpha:]][[:alpha:]''’.-]*( [[:alpha:]][[:alpha:]''’.-]*)?$' then x.shown end
  from (select left(case when lower(rtrim(w.parts[1], '.')) in ('mr', 'mrs', 'ms', 'miss', 'sir', 'dr', 'lady', 'lord',
                                'the', 'prince', 'princess', 'king', 'queen', 'captain', 'little', 'big', 'baby')
                    then concat_ws(' ', w.parts[1], w.parts[2]) else w.parts[1] end, 30) as shown
        from (select regexp_split_to_array(btrim(coalesce(p_name, '')), '\s+') as parts) w) x
$$;

create function private.pd_type(p_species text) returns text
language sql immutable set search_path = '' as $$
  select case when lower(btrim(p_species)) in ('dog', 'cat', 'rabbit') then lower(btrim(p_species)) else 'other' end
$$;

-- A city name only. A typed street, ZIP or other text with digits gives null.
create function private.pd_city(p_city text) returns text
language sql immutable set search_path = '' as $$
  select case when x.city !~ '^[[:alpha:]][[:alpha:] ''’.-]{1,59}$' then null
              when x.city in (lower(x.city), upper(x.city)) then initcap(x.city) else x.city end
  from (select btrim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')) as city) x
$$;

-- The city of the shelter's public directory listing, or of an address it
-- confirmed may be shown. A rescue run from a home may have neither.
create function private.pd_shelter_city(p_organization_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select private.pd_city(l.city) from public.organization_directory_listings l
     where l.organization_id = p_organization_id and l.listing_status = 'claimed'),
    (select private.pd_city(a.city) from public.organization_locations a
     where a.organization_id = p_organization_id and a.is_primary and private.sa1_is_shop_address(a)))
$$;

-- Every pet the directory and direct offers may use, listed or not: shown says
-- whether it may be listed, and waiting that its adopter has no account yet.
-- place: home (the city its Guardian entered), adopted (the city of the shelter
-- it came from) or shelter (waiting there now). Null when there is no city.
create function private.pd_known()
returns table(pet_id uuid, listing_id uuid, pet_name text, pet_type text, city text, place text,
              photo_bucket text, photo_path text, adoptable boolean, adopt_code text, shown boolean, waiting boolean)
language sql stable security definer set search_path = '' as $$
  -- With a Guardian.
  select p.id, d.listing_id, private.pd_first_name(p.name), private.pd_type(p.species),
         coalesce(h.city, s.city), case when h.city is not null then 'home' when s.city is not null then 'adopted' end,
         case when f.path is not null then 'pet-directory-photos' end, f.path, false, null::text,
         d.show_in_directory and not d.hidden_by_admin, false
  from public.pets p
  join private.pet_directory_settings d on d.pet_id = p.id
  left join lateral (select private.pd_city(x.city) as city from public.pet_profile_details x where x.pet_id = p.id) h on true
  left join lateral (select private.pd_shelter_city((private.l4_adoption(p.id)).shelter_organization_id) as city
                     where h.city is null) s on true
  left join lateral (select d.photo_path as path where d.photo_source_path = p.primary_photo_path) f on true
  where p.life_status = 'living' and p.record_status = 'active' and not p.is_demo
    and exists (select 1 from public.guardianships g
                where g.pet_id = p.id and g.relationship = 'primary' and g.status = 'active' and g.ended_at is null)
    and not exists (select 1 from private.pet_moves m
                    where m.pet_id = p.id and m.move_status in ('requested', 'in_review'))
  union all
  -- Offered for adoption now, from the facts the shelter certified.
  select p.id, d.listing_id, private.pd_first_name(a.facts ->> 'pet_name'), private.pd_type(a.facts ->> 'species'),
         c.city, case when c.city is not null then 'shelter' end,
         case when a.facts ->> 'photo_path' is not null then 'shelter-pet-photos' end, a.facts ->> 'photo_path',
         true, k.certificate_code, not d.hidden_by_admin, false
  from private.shelter_pets s
  join public.pets p on p.id = s.pet_id
  join private.pet_directory_settings d on d.pet_id = p.id
  cross join lateral (select private.adoptable_facts(s.id) as facts) a
  cross join lateral (select private.pd_shelter_city(s.shelter_organization_id) as city) c
  join lateral (select x.certificate_code from public.pawsport_certificates x
                where x.shelter_pet_id = s.id and not x.is_demo and private.s1_certificate_stands(x)
                order by x.issued_at desc limit 1) k on true
  where s.custody_status = 'in_care' and s.adoptable_at is not null and a.facts is not null
    and not exists (select 1 from public.guardianships g where g.pet_id = p.id and g.ended_at is null)
  union all
  -- Adopted, and the adopter has no account yet (owner decision, 2026-12-31).
  -- No photo: the shelter's photo is public only while the pet is adoptable.
  -- An adopter who declined, or asked not to be emailed, takes the pet off.
  select p.id, d.listing_id, private.pd_first_name(s.pet_name), private.pd_type(s.species),
         c.city, case when c.city is not null then 'adopted' end, null, null, false, null,
         not d.hidden_by_admin, true
  from private.shelter_pets s
  join public.pets p on p.id = s.pet_id
  join public.organizations o on o.id = s.shelter_organization_id
  join private.pet_directory_settings d on d.pet_id = p.id
  join lateral (select a.status, a.adopter_email from private.adoption_activations a
                where a.shelter_pet_id = s.id order by a.created_at desc, a.id limit 1) a
    on a.status in ('staged', 'invited', 'expired')
  cross join lateral (select private.pd_shelter_city(s.shelter_organization_id) as city) c
  where s.custody_status = 'in_care' and not s.is_demo and not p.is_demo
    and p.life_status = 'living' and p.record_status = 'active'
    and o.status = 'active' and o.verified_at is not null and not coalesce(o.is_demo, false)
    and o.organization_type_code in ('shelter', 'rescue')
    and not coalesce(private.adoption_email_opted_out(a.adopter_email), false)
    and (s.adoptable_at is null or private.adoptable_facts(s.id) is null)
    and not exists (select 1 from public.guardianships g where g.pet_id = p.id and g.ended_at is null)
$$;

-- Every listed pet, whether or not the directory is open.
create function private.pd_listed()
returns table(pet_id uuid, listing_id uuid, pet_name text, pet_type text, city text, place text,
              photo_bucket text, photo_path text, adoptable boolean, adopt_code text)
language sql stable security definer set search_path = '' as $$
  select k.pet_id, k.listing_id, k.pet_name, k.pet_type, k.city, k.place, k.photo_bucket, k.photo_path,
         k.adoptable, k.adopt_code
  from private.pd_known() k where k.shown
$$;

-------------------------------------------------------------------------------
-- 4. Clean photo copies
-------------------------------------------------------------------------------
-- {listing id}/{random id}.jpg, so a file name says nothing about the pet's
-- record or its Guardian. The app re-encodes the photo first, which drops its
-- location data; the database cannot look inside a file.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('pet-directory-photos', 'pet-directory-photos', false, 5242880, array['image/jpeg']);

create function private.pd_photo_guardian(p_name text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.pet_directory_settings d
    where d.listing_id::text = split_part(p_name, '/', 1)
      and p_name ~ '^[^/]+/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
      and case p_action
        when 'open' then private.is_active_guardian(d.pet_id, (select auth.uid()), array['primary', 'co_guardian'])
                         or coalesce(private.is_platform_admin(), false)
        when 'add' then private.is_active_guardian(d.pet_id, (select auth.uid()), array['primary'])
        -- The copy in use is changed or cleared first.
        when 'remove' then private.is_active_guardian(d.pet_id, (select auth.uid()), array['primary'])
                           and d.photo_path is distinct from p_name
        else false end)
$$;

create function private.pd_photo_public(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  -- Only a direct download, never a listing or a signed link: a link would
  -- outlive the Guardian's choice.
  select coalesce(current_setting('storage.operation', true), '')
           in ('storage.object.get_authenticated', 'object.get_authenticated')
    and public.pet_directory_open()
    and exists (select 1 from private.pet_directory_settings d where d.photo_path = p_name)
    and exists (select 1 from private.pd_listed() l
                where l.photo_bucket = 'pet-directory-photos' and l.photo_path = p_name)
$$;

-- No update policy: a file is never replaced, moved or overwritten.
create policy pet_directory_photo_guardian_add on storage.objects for insert to authenticated
  with check (bucket_id = 'pet-directory-photos' and private.pd_photo_guardian(name, 'add'));
create policy pet_directory_photo_guardian_open on storage.objects for select to authenticated
  using (bucket_id = 'pet-directory-photos' and private.pd_photo_guardian(name, 'open'));
create policy pet_directory_photo_guardian_remove on storage.objects for delete to authenticated
  using (bucket_id = 'pet-directory-photos' and private.pd_photo_guardian(name, 'remove'));
create policy pet_directory_photo_public_open on storage.objects for select to anon, authenticated
  using (bucket_id = 'pet-directory-photos' and private.pd_photo_public(name));

-- Puts an uploaded copy in use, or clears it with null. p_source_path is the
-- main photo it was made from; a copy of an older photo is refused.
create function private.pd_set_photo(p_pet_id uuid, p_photo_path text, p_source_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pet public.pets;
  v_previous text;
begin
  select p.* into v_pet from public.pets p where p.id = p_pet_id for no key update;
  select d.photo_path into v_previous from private.pet_directory_settings d where d.pet_id = p_pet_id for update;
  if v_pet.id is null then
    raise exception 'Pet not found' using errcode = 'P0002';
  end if;
  if p_photo_path is not null then
    if p_source_path is null or p_source_path is distinct from v_pet.primary_photo_path then
      raise exception 'The main photo changed. Make the copy again' using errcode = '40001', hint = 'photo_changed';
    end if;
    if not exists (select 1 from private.pet_directory_settings d
                   join storage.objects f on f.bucket_id = 'pet-directory-photos' and f.name = p_photo_path
                   where d.pet_id = p_pet_id and starts_with(p_photo_path, d.listing_id::text || '/')) then
      raise exception 'Upload the photo first' using errcode = '22023', hint = 'photo_not_found';
    end if;
  end if;
  update private.pet_directory_settings d
  set photo_path = p_photo_path, photo_source_path = case when p_photo_path is not null then p_source_path end,
      updated_by = (select auth.uid()), updated_at = clock_timestamp()
  where d.pet_id = p_pet_id;
  return nullif(v_previous, p_photo_path);
end $$;

-- Returns the previous copy, which the caller then removes from the bucket.
create function public.set_pet_directory_photo(p_pet_id uuid, p_photo_path text, p_source_path text default null)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_active_guardian(p_pet_id, (select auth.uid()), array['primary']) then
    raise exception 'Only the pet''s primary Guardian can change its photo' using errcode = '42501';
  end if;
  return private.pd_set_photo(p_pet_id, p_photo_path, p_source_path);
end $$;

-- For the one-time copy of photos uploaded before the directory. Server only.
create function public.service_pet_directory_photos_due(p_limit integer default 100)
returns table(pet_id uuid, listing_id uuid, source_path text)
language sql stable security definer set search_path = '' as $$
  select p.id, d.listing_id, p.primary_photo_path
  from public.pets p join private.pet_directory_settings d on d.pet_id = p.id
  where p.primary_photo_path is not null and d.photo_source_path is distinct from p.primary_photo_path
    and d.show_in_directory and not d.hidden_by_admin
    and p.life_status = 'living' and p.record_status = 'active' and not p.is_demo
    and exists (select 1 from public.guardianships g
                where g.pet_id = p.id and g.relationship = 'primary' and g.status = 'active' and g.ended_at is null)
  order by p.id limit greatest(1, least(coalesce(p_limit, 100), 500))
$$;
create function public.service_set_pet_directory_photo(p_pet_id uuid, p_photo_path text, p_source_path text) returns text
language sql security definer set search_path = '' as $$
  select private.pd_set_photo(p_pet_id, p_photo_path, p_source_path)
$$;

-------------------------------------------------------------------------------
-- 5. Public reads
-------------------------------------------------------------------------------
-- Pages asked for by one caller in ten minutes. The caller is a digest, and
-- rows older than a day are removed.
create table private.pet_directory_reads (
  caller text not null,
  window_start timestamptz not null,
  pages integer not null default 1,
  primary key (caller, window_start)
);
create index pet_directory_reads_window on private.pet_directory_reads(window_start);
alter table private.pet_directory_reads enable row level security;
revoke all on private.pet_directory_reads from public, anon, authenticated;

create function private.pd_count_page() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := date_bin('10 minutes', now(), timestamptz '2027-01-01');
  v_pages integer;
begin
  insert into private.pet_directory_reads as r (caller, window_start)
  values (private.p1c_verify_caller_key(), v_window)
  on conflict (caller, window_start) do update set pages = r.pages + 1
  returning r.pages into v_pages;
  if v_pages = 1 then
    delete from private.pet_directory_reads r where r.window_start < now() - interval '1 day';
  end if;
  if v_pages > 60 then
    raise exception 'Too many pages at once. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_requests';
  end if;
end $$;

-- Adoptable pets first, then by the random listing id, so the order says
-- nothing about when a pet joined.
create function public.public_pet_directory(p_type text default null, p_city text default null,
                                            p_limit integer default 24, p_offset integer default 0)
returns table(listing_id uuid, pet_name text, pet_type text, city text, place text,
              photo_bucket text, photo_path text, adoptable boolean, adopt_code text, total_count bigint)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.pet_directory_open() then
    return;
  end if;
  perform private.pd_count_page();
  return query
  select l.listing_id, l.pet_name, l.pet_type, l.city, l.place, l.photo_bucket, l.photo_path, l.adoptable, l.adopt_code,
         count(*) over ()
  from private.pd_listed() l
  where (nullif(btrim(p_type), '') is null or l.pet_type = lower(btrim(p_type)))
    and (nullif(btrim(p_city), '') is null or lower(l.city) = lower(btrim(p_city)))
  order by l.adoptable desc, l.listing_id
  limit greatest(1, least(coalesce(p_limit, 24), 24)) offset greatest(0, coalesce(p_offset, 0));
end $$;

-- The city filter.
create function public.public_pet_directory_cities() returns table(city text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.pet_directory_open() then
    return;
  end if;
  perform private.pd_count_page();
  return query select min(l.city) from private.pd_listed() l where l.city is not null group by lower(l.city) order by 1;
end $$;

-------------------------------------------------------------------------------
-- 6. The Guardian's choices and notice
-------------------------------------------------------------------------------
-- Works while the directory is closed, so a pet can be hidden before it opens.
create function public.my_pet_directory_settings()
returns table(pet_id uuid, pet_name text, show_in_directory boolean, direct_offers boolean, offer_email boolean,
              hidden_by_admin boolean, can_turn_on boolean, listing_id uuid, main_photo_path text,
              photo_ready boolean, listed boolean, listed_name text, listed_city text, listed_place text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, d.show_in_directory, d.direct_offers, d.offer_email, d.hidden_by_admin,
         g.relationship = 'primary', d.listing_id, p.primary_photo_path,
         coalesce(d.photo_source_path = p.primary_photo_path, false),
         l.pet_id is not null, l.pet_name, l.city, l.place
  from public.guardianships g
  join public.pets p on p.id = g.pet_id
  join private.pet_directory_settings d on d.pet_id = p.id
  left join private.pd_listed() l on l.pet_id = p.id
  where g.guardian_id = (select auth.uid()) and g.status = 'active' and g.ended_at is null
    and p.life_status = 'living' and p.record_status = 'active'
  order by p.name, p.id
$$;

-- Any current Guardian can turn a choice off. Only the primary Guardian can
-- turn one on.
create function public.save_pet_directory_settings(p_pet_id uuid, p_settings jsonb)
returns table(show_in_directory boolean, direct_offers boolean, offer_email boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row private.pet_directory_settings;
  v_new private.pet_directory_settings;
begin
  if v_uid is null or p_pet_id is null
     or not private.is_active_guardian(p_pet_id, v_uid, array['primary', 'co_guardian']) then
    raise exception 'Only the pet''s Guardians can change this' using errcode = '42501';
  end if;
  perform private.p1_only_keys(p_settings, array['show_in_directory', 'direct_offers', 'offer_email']);
  select d.* into v_row from private.pet_directory_settings d where d.pet_id = p_pet_id for update;
  v_new := v_row;
  v_new.show_in_directory := coalesce(private.p1_bool(p_settings, 'show_in_directory'), v_row.show_in_directory);
  v_new.direct_offers := coalesce(private.p1_bool(p_settings, 'direct_offers'), v_row.direct_offers);
  v_new.offer_email := coalesce(private.p1_bool(p_settings, 'offer_email'), v_row.offer_email);
  if ((v_new.show_in_directory and not v_row.show_in_directory) or (v_new.direct_offers and not v_row.direct_offers)
      or (v_new.offer_email and not v_row.offer_email))
     and not private.is_active_guardian(p_pet_id, v_uid, array['primary']) then
    raise exception 'Only the pet''s primary Guardian can turn this on' using errcode = '42501', hint = 'primary_only';
  end if;
  if (v_new.show_in_directory, v_new.direct_offers, v_new.offer_email)
     is distinct from (v_row.show_in_directory, v_row.direct_offers, v_row.offer_email) then
    update private.pet_directory_settings d
    set show_in_directory = v_new.show_in_directory, direct_offers = v_new.direct_offers, offer_email = v_new.offer_email,
        updated_by = v_uid, updated_at = clock_timestamp()
    where d.pet_id = p_pet_id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'pet_directory.settings_changed', 'pet', p_pet_id, 'success',
            jsonb_build_object('show_in_directory', v_new.show_in_directory, 'direct_offers', v_new.direct_offers,
                               'offer_email', v_new.offer_email));
  end if;
  return query select v_new.show_in_directory, v_new.direct_offers, v_new.offer_email;
end $$;

create table private.pet_directory_notices (
  guardian_id uuid not null references public.profiles(id) on delete cascade,
  notice_version text not null check (char_length(notice_version) between 1 and 40),
  channel text not null check (channel in ('sign_in', 'email')),
  noticed_at timestamptz not null default clock_timestamp(),
  primary key (guardian_id, notice_version, channel)
);
alter table private.pet_directory_notices enable row level security;
revoke all on private.pet_directory_notices from public, anon, authenticated;
comment on table private.pet_directory_notices is
  '#862: who was told about the pet directory, when and how. Kept as evidence of notice.';

-- The wording a Guardian must see. A material change gets a new version.
create function private.pd_notice_version() returns text
language sql immutable set search_path = '' as $$ select 'pet-directory-v1'::text $$;

create function public.pet_directory_notice_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.pet_directory_open()
    and exists (select 1 from public.guardianships g join public.pets p on p.id = g.pet_id
                where g.guardian_id = (select auth.uid()) and g.status = 'active' and g.ended_at is null
                  and p.life_status = 'living' and p.record_status = 'active')
    and not exists (select 1 from private.pet_directory_notices n
                    where n.guardian_id = (select auth.uid()) and n.notice_version = private.pd_notice_version()
                      and n.channel = 'sign_in')
$$;

create function public.mark_pet_directory_notice_seen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into private.pet_directory_notices(guardian_id, notice_version, channel)
  values ((select auth.uid()), private.pd_notice_version(), 'sign_in') on conflict do nothing;
end $$;

-------------------------------------------------------------------------------
-- 7. Administrators
-------------------------------------------------------------------------------
create function public.platform_set_pet_directory_open(p_open boolean, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
begin
  if p_open is null then
    raise exception 'Choose open or closed' using errcode = '22023';
  end if;
  if p_open and not exists (select 1 from private.pet_directory_switch s where s.is_open) then
    raise exception 'The pet directory has not been released yet' using errcode = '23514', hint = 'not_released';
  end if;
  if p_open is distinct from public.pet_directory_open() then
    insert into private.pet_directory_switch(is_open, reason, set_by) values (p_open, v_reason, v_uid);
  end if;
  return p_open;
end $$;

create function public.platform_set_pet_listing_hidden(p_pet_id uuid, p_hidden boolean, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_reason text := private.ba1_reason(p_reason);
begin
  if p_hidden is null then
    raise exception 'Choose hidden or shown' using errcode = '22023';
  end if;
  update private.pet_directory_settings d
  set hidden_by_admin = p_hidden, updated_by = v_uid, updated_at = clock_timestamp() where d.pet_id = p_pet_id;
  if not found then
    raise exception 'Pet not found' using errcode = 'P0002';
  end if;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'pet_directory.admin_hidden', 'pet', p_pet_id, 'success',
          jsonb_build_object('hidden', p_hidden, 'reason', v_reason));
  return p_hidden;
end $$;

-------------------------------------------------------------------------------
-- 8. Grants
-------------------------------------------------------------------------------
revoke all on function private.pd_new_pet(), private.pd_new_home(), private.pd_first_name(text), private.pd_type(text),
  private.pd_city(text), private.pd_shelter_city(uuid), private.pd_known(), private.pd_listed(), private.pd_photo_guardian(text, text),
  private.pd_photo_public(text), private.pd_set_photo(uuid, text, text), private.pd_count_page(),
  private.pd_notice_version()
  from public, anon, authenticated;
revoke all on function public.pet_directory_open(), public.public_pet_directory(text, text, integer, integer),
  public.public_pet_directory_cities(), public.my_pet_directory_settings(),
  public.save_pet_directory_settings(uuid, jsonb), public.set_pet_directory_photo(uuid, text, text),
  public.pet_directory_notice_due(), public.mark_pet_directory_notice_seen(),
  public.platform_set_pet_directory_open(boolean, text), public.platform_set_pet_listing_hidden(uuid, boolean, text),
  public.service_pet_directory_photos_due(integer), public.service_set_pet_directory_photo(uuid, text, text)
  from public, anon, authenticated;
-- Storage rules call these two as the person asking.
grant execute on function private.pd_photo_guardian(text, text) to authenticated;
grant execute on function private.pd_photo_public(text) to anon, authenticated;
grant execute on function public.pet_directory_open(), public.public_pet_directory(text, text, integer, integer),
  public.public_pet_directory_cities() to anon, authenticated;
grant execute on function public.my_pet_directory_settings(), public.save_pet_directory_settings(uuid, jsonb),
  public.set_pet_directory_photo(uuid, text, text), public.pet_directory_notice_due(),
  public.mark_pet_directory_notice_seen(), public.platform_set_pet_directory_open(boolean, text),
  public.platform_set_pet_listing_hidden(uuid, boolean, text) to authenticated;
grant execute on function public.service_pet_directory_photos_due(integer),
  public.service_set_pet_directory_photo(uuid, text, text) to service_role;

comment on function public.public_pet_directory(text, text, integer, integer) is
  '#862: listed pets, at most 24 a page: first name, type, city and photo. Never the pet id, breed, age, ZIP, Guardian or health data. Empty while the directory is closed.';

-- Guardian details and offer interests (#746): data entry only. No alerts,
-- distance matching or recommendations read these values yet.
--   profiles                   first_name, last_name; full_name stays filled
--                              from them for everything that already reads it
--   guardian_private_details   city, state, ZIP and account-level interests:
--                              readable by that Guardian only, deleted with
--                              the account (existing cascade)

-------------------------------------------------------------------------------
-- 1. First and last name
-------------------------------------------------------------------------------
-- Null means "not confirmed by the person": existing names are never split here.
alter table public.profiles
  add column first_name text check (first_name is null or char_length(first_name) between 1 and 80),
  add column last_name text check (last_name is null or char_length(last_name) between 1 and 80);

comment on column public.profiles.first_name is
  'Entered by the person. Null until they confirm it; never guessed from full_name.';
comment on column public.profiles.last_name is
  'Entered by the person. Null until they confirm it; never guessed from full_name.';

-- full_name follows the two names. A writer that only knows full_name still
-- works, and clears the two names because they may no longer match.
create function private.sync_profile_full_name() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.first_name := nullif(btrim(new.first_name), '');
  new.last_name := nullif(btrim(new.last_name), '');
  if tg_op = 'UPDATE'
     and new.first_name is not distinct from old.first_name
     and new.last_name is not distinct from old.last_name then
    if new.full_name is distinct from old.full_name
       and new.full_name is distinct from concat_ws(' ', new.first_name, new.last_name) then
      new.first_name := null;
      new.last_name := null;
    end if;
    return new;
  end if;
  if new.first_name is not null or new.last_name is not null then
    new.full_name := concat_ws(' ', new.first_name, new.last_name);
  end if;
  return new;
end $$;
revoke all on function private.sync_profile_full_name() from public, anon, authenticated;

create trigger profiles_sync_full_name before insert or update on public.profiles
  for each row execute function private.sync_profile_full_name();

-- Sign-up sends the two names when the form asks for them. The text comes from
-- the browser, so it is cut to length instead of failing the sign-up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  onboarding text := coalesce(new.raw_user_meta_data->>'onboarding_type', 'guardian');
  legacy_kind public.participant_type;
  role_code text;
begin
  insert into public.profiles(id,full_name,first_name,last_name)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),
    nullif(btrim(left(btrim(new.raw_user_meta_data->>'first_name'),80)),''),
    nullif(btrim(left(btrim(new.raw_user_meta_data->>'last_name'),80)),''))
  on conflict(id) do nothing;

  if onboarding not in ('guardian','shelter','petbiz','rave_vendor') then onboarding := 'guardian'; end if;
  legacy_kind := onboarding::public.participant_type;
  role_code := case when onboarding='shelter' then 'shelter_member'
                    when onboarding in ('petbiz','rave_vendor') then 'partner_member'
                    else 'guardian' end;

  insert into public.participant_roles(user_id,participant_type)
  values(new.id,legacy_kind) on conflict do nothing;
  insert into public.user_roles(user_id,role_code)
  values(new.id,role_code) on conflict do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public,anon,authenticated;

-------------------------------------------------------------------------------
-- 2. City, state, ZIP and offer interests
-------------------------------------------------------------------------------
-- The interest codes match src/lib/offer-interests.ts (checked by its test).
-- They are for people's offers; pet interests stay in guardian_pet_preferences.
alter table public.guardian_private_details
  add column city text check (city is null or char_length(city) <= 120),
  add column state_province text check (state_province is null or state_province ~ '^[A-Z]{2}$'),
  add column postal_code text check (postal_code is null or postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  add column offer_interests text[] not null default '{}'
    constraint guardian_private_details_offer_interests_check check (
      array_position(offer_interests, null) is null
      and cardinality(offer_interests) <= 10
      and offer_interests <@ array[
        'restaurants', 'groceries', 'shopping_gifts', 'hair_beauty', 'fitness_wellness',
        'home_garden', 'car_care', 'events_entertainment', 'travel_hotels', 'classes_hobbies']
    );

comment on table public.guardian_private_details is
  'The Guardian''s address, ZIP, emergency contact (#558) and offer interests (#746). Human data, readable by that Guardian only; never part of pet data.';
comment on column public.guardian_private_details.offer_interests is
  'Types of offers for people this Guardian wants to hear about. A saved choice only: not consent to email or alerts.';

-- Same signature and rules as before (partial save, own row), with more keys.
create or replace function public.save_guardian_private_details(p_details jsonb)
returns table(updated_at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  d jsonb := p_details;
  v_state text;
  v_zip text;
  v_interests text[];
  v_row public.guardian_private_details;
begin
  if v_uid is null then
    raise exception 'Sign in to save your details' using errcode = '42501';
  end if;
  perform private.p1_only_keys(d, array['street_address_1', 'street_address_2', 'city', 'state_province', 'postal_code',
    'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relationship', 'offer_interests']);

  v_state := upper(private.p1_text(d, 'state_province', 2));
  if v_state !~ '^[A-Z]{2}$' then
    raise exception 'Use the two-letter state code' using errcode = '22023';
  end if;
  v_zip := private.p1_text(d, 'postal_code', 10);
  if v_zip !~ '^[0-9]{5}(-[0-9]{4})?$' then
    raise exception 'Enter a 5-digit ZIP code' using errcode = '22023';
  end if;
  if d ? 'offer_interests' then
    if jsonb_typeof(d -> 'offer_interests') <> 'array' then
      raise exception 'offer_interests must be a list' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct x), '{}') into v_interests
    from jsonb_array_elements_text(d -> 'offer_interests') x;
  end if;

  insert into public.guardian_private_details(guardian_id) values (v_uid) on conflict (guardian_id) do nothing;
  update public.guardian_private_details g set
    street_address_1 = case when d ? 'street_address_1' then private.p1_text(d, 'street_address_1', 200) else g.street_address_1 end,
    street_address_2 = case when d ? 'street_address_2' then private.p1_text(d, 'street_address_2', 200) else g.street_address_2 end,
    city = case when d ? 'city' then private.p1_text(d, 'city', 120) else g.city end,
    state_province = case when d ? 'state_province' then v_state else g.state_province end,
    postal_code = case when d ? 'postal_code' then v_zip else g.postal_code end,
    emergency_contact_name = case when d ? 'emergency_contact_name' then private.p1_text(d, 'emergency_contact_name', 160) else g.emergency_contact_name end,
    emergency_contact_phone = case when d ? 'emergency_contact_phone' then private.p1_text(d, 'emergency_contact_phone', 40) else g.emergency_contact_phone end,
    emergency_contact_relationship = case when d ? 'emergency_contact_relationship' then private.p1_text(d, 'emergency_contact_relationship', 80) else g.emergency_contact_relationship end,
    offer_interests = case when d ? 'offer_interests' then v_interests else g.offer_interests end,
    updated_at = now()
  where g.guardian_id = v_uid
  returning g.* into v_row;
  return query select v_row.updated_at;
end $$;
revoke all on function public.save_guardian_private_details(jsonb) from public, anon;
grant execute on function public.save_guardian_private_details(jsonb) to authenticated;

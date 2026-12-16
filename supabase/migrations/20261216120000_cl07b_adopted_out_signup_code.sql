-- CL-07b (#598, W-052): the shelter's adopted-out pet list with an in-person
-- sign-up code. Founder decision in chat, 2026-12-16 (logged on #355): record
-- the sign-up code in the database as part of the shelter's adopted-out list,
-- with a one-time code and QR, the microchip, the name and the pet basics,
-- including report card details.
--
-- Builds on CL-07 (20261210160000). Nothing here sends email. A shelter member
-- records the adoption (record_adoption_activation, unchanged), adds the
-- report card basics, and issues a one-time sign-up code to hand the adopter
-- at the counter (printed or as a QR). The adopter signs in and enters or
-- scans it; acceptance runs through CL-07's accept_adoption_activation, so the
-- pet gets the same verified `shelter_record` adoption and ShelterCARD
-- eligibility with no new rule.
--
-- The code itself is stored (founder decision) so staff can show it again from
-- the list. It is readable only by the recording shelter's active members and
-- platform administrators, through RPCs (the table stays private with no
-- client grants). It works once, expires with the invitation (30 days), is
-- revoked when re-issued or withdrawn, and is cleared on purge. Its secure
-- token holds only a digest, like every other CL-07 token.
--
-- Report card basics here are non-clinical: appearance, weight, spay/neuter
-- status, compatibility, energy, personality and care notes. Clinical history
-- (vaccines, conditions, medication) stays out, as in CL-07.

-------------------------------------------------------------------------------
-- 1. Columns
-------------------------------------------------------------------------------
alter table private.adoption_activations
  add column signup_code text check (signup_code is null or signup_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$'),
  add column signup_code_token_id uuid references private.secure_tokens(id) on delete set null,
  add column signup_code_issued_at timestamptz,
  add column signup_code_issued_by uuid references public.profiles(id) on delete set null,
  add column report_card jsonb not null default '{}'::jsonb check (jsonb_typeof(report_card) = 'object');

create unique index adoption_activations_signup_code on private.adoption_activations(signup_code)
  where signup_code is not null;
create index adoption_activations_signup_code_token on private.adoption_activations(signup_code_token_id);
create index adoption_activations_signup_code_issued_by on private.adoption_activations(signup_code_issued_by);

comment on column private.adoption_activations.signup_code is
  'CL-07b: one-time sign-up code handed to the adopter in person (10 Crockford base32 characters, shown as XXXXX-XXXXX). Stored by founder decision (2026-12-16); readable only by the recording shelter''s active members and platform administrators through RPCs. Cleared on purge.';
comment on column private.adoption_activations.report_card is
  'CL-07b: non-clinical report card basics the shelter recorded (see private.cl07b_parse_report_card). No clinical data.';

-- Purge also clears the code and report card.
create function private.cl07b_clear_on_purge() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'purged' then
    new.signup_code := null;
    new.report_card := '{}'::jsonb;
  end if;
  return new;
end $$;
create trigger adoption_activations_cl07b_purge before update on private.adoption_activations
  for each row execute function private.cl07b_clear_on_purge();

-------------------------------------------------------------------------------
-- 2. Helpers
-------------------------------------------------------------------------------
-- Crockford base32: no I, L, O or U.
create function private.cl07b_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code text := '';
  i integer;
begin
  for i in 0..9 loop
    -- 256 is a multiple of 32, so the modulo is unbiased.
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end $$;

-- Accepts what a person types or a QR carries: any case, spaces, dashes, and
-- the look-alikes O->0, I/L->1. Returns null when it cannot be a code.
create function private.cl07b_normalize_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case when v ~ '^[0-9A-HJKMNP-TV-Z]{10}$' then v end
  from (select translate(regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g'), 'OIL', '011') as v) s
$$;

-- The CL-07 token functions take a token of at least 32 characters. The
-- sign-up code maps to one fixed, versioned token string, so CL-07's preview
-- and accept run unchanged and only a digest is stored.
create function private.cl07b_token_for(p_code text) returns text
language sql immutable set search_path = '' as $$
  select 'adoption-signup-code:v1:' || p_code
$$;

-- Validates the report card. Unknown keys (including any clinical field) are
-- refused. Returns the cleaned object.
create function private.cl07b_parse_report_card(p_card jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_key text;
  v_allowed constant text[] := array['color_markings', 'weight', 'weight_unit', 'altered_status',
    'good_with_dogs', 'good_with_cats', 'good_with_kids', 'energy_level', 'personality', 'care_notes'];
  v_out jsonb := '{}'::jsonb;
  v_text text;
  v_weight numeric;
begin
  if p_card is null then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_card) <> 'object' then
    raise exception 'The report card must be a JSON object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_card) loop
    if not v_key = any(v_allowed) then
      raise exception 'Unknown report card field: %', v_key using errcode = '22023',
        hint = 'allowed: ' || array_to_string(v_allowed, ', ');
    end if;
    if jsonb_typeof(p_card -> v_key) not in ('string', 'null') then
      raise exception 'Report card field % must be text', v_key using errcode = '22023';
    end if;
  end loop;

  v_text := nullif(btrim(p_card ->> 'color_markings'), '');
  if char_length(v_text) > 100 then
    raise exception 'Colour and markings are limited to 100 characters' using errcode = '22023';
  end if;
  if v_text is not null then v_out := v_out || jsonb_build_object('color_markings', v_text); end if;

  v_text := nullif(btrim(p_card ->> 'weight'), '');
  if v_text is not null then
    if v_text !~ '^[0-9]{1,3}(\.[0-9])?$' then
      raise exception 'Weight is a number with at most one decimal place' using errcode = '22023';
    end if;
    v_weight := v_text::numeric;
    if v_weight <= 0 or v_weight > 400 then
      raise exception 'Weight must be more than 0 and at most 400' using errcode = '22023';
    end if;
    if coalesce(p_card ->> 'weight_unit', '') not in ('lb', 'kg') then
      raise exception 'Weight needs a unit: lb or kg' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('weight', v_text, 'weight_unit', p_card ->> 'weight_unit');
  elsif nullif(btrim(p_card ->> 'weight_unit'), '') is not null
        and p_card ->> 'weight_unit' not in ('lb', 'kg') then
    raise exception 'Weight unit must be lb or kg' using errcode = '22023';
  end if;

  v_text := nullif(btrim(p_card ->> 'altered_status'), '');
  if v_text is not null then
    if v_text not in ('unknown', 'unaltered', 'spayed', 'neutered') then
      raise exception 'Spay or neuter status must be unknown, unaltered, spayed or neutered' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('altered_status', v_text);
  end if;

  foreach v_key in array array['good_with_dogs', 'good_with_cats', 'good_with_kids'] loop
    v_text := nullif(btrim(p_card ->> v_key), '');
    if v_text is not null then
      if v_text not in ('yes', 'no', 'not_tested') then
        raise exception '% must be yes, no or not_tested', v_key using errcode = '22023';
      end if;
      v_out := v_out || jsonb_build_object(v_key, v_text);
    end if;
  end loop;

  v_text := nullif(btrim(p_card ->> 'energy_level'), '');
  if v_text is not null then
    if v_text not in ('low', 'medium', 'high') then
      raise exception 'Energy level must be low, medium or high' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('energy_level', v_text);
  end if;

  v_text := nullif(btrim(p_card ->> 'personality'), '');
  if char_length(v_text) > 500 then
    raise exception 'Personality is limited to 500 characters' using errcode = '22023';
  end if;
  if v_text is not null then v_out := v_out || jsonb_build_object('personality', v_text); end if;

  v_text := nullif(btrim(p_card ->> 'care_notes'), '');
  if char_length(v_text) > 1000 then
    raise exception 'Care notes are limited to 1000 characters' using errcode = '22023';
  end if;
  if v_text is not null then v_out := v_out || jsonb_build_object('care_notes', v_text); end if;

  return v_out;
end $$;

revoke all on function private.cl07b_clear_on_purge() from public, anon, authenticated;
revoke all on function private.cl07b_new_code() from public, anon, authenticated;
revoke all on function private.cl07b_normalize_code(text) from public, anon, authenticated;
revoke all on function private.cl07b_token_for(text) from public, anon, authenticated;
revoke all on function private.cl07b_parse_report_card(jsonb) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 3. Shelter commands
-------------------------------------------------------------------------------
-- Records (or updates) the report card while the adoption is still open.
create function public.set_adoption_report_card(p_activation_id uuid, p_report_card jsonb)
returns table(activation_id uuid, report_card jsonb, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_card jsonb;
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  v_card := private.cl07b_parse_report_card(p_report_card);
  select * into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'This adoption can no longer be changed (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;
  if v_act.report_card = v_card then
    return query select v_act.id, v_act.report_card, false;
    return;
  end if;
  update private.adoption_activations a set report_card = v_card where a.id = v_act.id;
  perform private.cl07_audit(v_user, 'adoption_activation.report_card_set', v_act.id, 'success',
                             jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
                                                           from jsonb_object_keys(v_card) k)));
  return query select v_act.id, v_card, true;
end $$;

-- Issues (or re-issues) the one-time sign-up code. Re-issuing revokes the
-- previous code. The adoption moves to `invited` and keeps CL-07's 30-day
-- window, starting when it was first invited.
create function public.issue_adoption_signup_code(p_activation_id uuid)
returns table(activation_id uuid, signup_code text, expires_at timestamptz, status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_org uuid;
  v_act private.adoption_activations;
  v_code text;
  v_expires timestamptz;
  v_token uuid;
  v_try integer := 0;
begin
  select a.shelter_organization_id into v_org from private.adoption_activations a where a.id = p_activation_id;
  if v_user is null or not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  perform 1 from public.organizations o where o.id = v_org for share;
  select * into v_act from private.adoption_activations a where a.id = p_activation_id for update;
  if not private.cl07_is_shelter_member(v_org, v_user) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;

  if v_act.status = 'invited' and v_act.expires_at is not null and v_act.expires_at <= clock_timestamp() then
    -- Return instead of raising, so the expiry persists (as CL-07's send does).
    perform private.cl07_expire(v_act.id);
    return query select v_act.id, null::text, v_act.expires_at, 'expired'::text;
    return;
  end if;
  if v_act.status not in ('staged', 'invited') then
    raise exception 'A sign-up code cannot be issued (status %)', v_act.status using errcode = '23514', hint = v_act.status;
  end if;

  -- Revoke the previous code's token, if any.
  if v_act.signup_code_token_id is not null then
    update private.secure_tokens t set revoked_at = clock_timestamp()
    where t.id = v_act.signup_code_token_id and t.used_at is null and t.revoked_at is null;
  end if;

  v_expires := coalesce(v_act.expires_at, clock_timestamp() + private.cl07_invitation_ttl());
  loop
    v_try := v_try + 1;
    v_code := private.cl07b_new_code();
    exit when not exists (select 1 from private.adoption_activations a where a.signup_code = v_code)
          and not exists (select 1 from private.secure_tokens t
                          where t.token_digest = private.cl07_token_digest(private.cl07b_token_for(v_code)));
    if v_try >= 5 then
      raise exception 'Could not issue a unique code; try again' using errcode = '40001';
    end if;
  end loop;

  insert into private.secure_tokens(purpose, token_digest, target_type, target_id, expires_at, created_by)
  values ('adoption_activation', private.cl07_token_digest(private.cl07b_token_for(v_code)),
          'adoption_activation', v_act.id, v_expires, v_user)
  returning id into v_token;

  update private.adoption_activations a
  set status = 'invited',
      invited_at = coalesce(a.invited_at, clock_timestamp()),
      expires_at = v_expires,
      signup_code = v_code,
      signup_code_token_id = v_token,
      signup_code_issued_at = clock_timestamp(),
      signup_code_issued_by = v_user
  where a.id = v_act.id;

  perform private.cl07_audit(v_user, 'adoption_activation.signup_code_issued', v_act.id, 'success',
                             jsonb_build_object('reissued', v_act.signup_code is not null));
  return query select v_act.id, v_code, v_expires, 'invited'::text;
end $$;

-- The shelter's adopted-out list: every adoption it recorded, with the pet
-- basics, report card, microchip and the current sign-up code.
create function public.list_adopted_out_pets(p_shelter_organization_id uuid)
returns table(activation_id uuid, status text, source_adoption_id text, source_animal_id text,
              adopter_name text, adopter_email text, pet_name text, species text, breed text, sex text,
              approximate_birth_date date, microchip_number text, adoption_date date, report_card jsonb,
              signup_code text, signup_code_issued_at timestamptz, expires_at timestamptz,
              accepted_at timestamptz, conflict_reason text,
              can_issue_code boolean, can_edit boolean, can_withdraw boolean,
              created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_shelter_organization_id is null
     or (not private.is_platform_admin() and not private.cl07_is_shelter_member(p_shelter_organization_id, v_user)) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  return query
  select a.id,
         case when a.status = 'invited' and a.expires_at <= now() then 'expired' else a.status end,
         a.source_adoption_id, a.source_animal_id, a.adopter_name, a.adopter_email,
         a.pet_name, a.species, a.breed, a.sex, a.approximate_birth_date, a.microchip_number, a.adoption_date,
         a.report_card,
         -- Show the code only while it can still be used.
         case when a.status = 'invited' and a.expires_at > now() and t.id is not null
                   and t.used_at is null and t.revoked_at is null then a.signup_code end,
         a.signup_code_issued_at, a.expires_at, a.accepted_at, a.conflict_reason,
         (a.status = 'staged' or (a.status = 'invited' and a.expires_at > now())),
         (a.status = 'staged' or (a.status = 'invited' and a.expires_at > now())),
         a.status in ('staged', 'invited', 'conflict'),
         a.created_at, a.updated_at
  from private.adoption_activations a
  left join private.secure_tokens t on t.id = a.signup_code_token_id
  where a.shelter_organization_id = p_shelter_organization_id
  order by a.adoption_date desc, a.created_at desc, a.id;
end $$;

-------------------------------------------------------------------------------
-- 4. Adopter commands (signed in)
-------------------------------------------------------------------------------
create function public.preview_adoption_signup_code(p_code text)
returns table(availability text, shelter_name text, pet_name text, species text, breed text, sex text,
              adoption_date date, expires_at timestamptz, link_candidate_pet_ids uuid[], report_card jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_code text := private.cl07b_normalize_code(p_code);
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_code is null then
    return;
  end if;
  return query
  -- A replaced code (no longer the activation's current one) reads as closed.
  select case when a.id is null then 'closed' else p.availability end, p.shelter_name, p.pet_name, p.species, p.breed, p.sex, p.adoption_date, p.expires_at,
         p.link_candidate_pet_ids,
         case when p.availability = 'open' then a.report_card else '{}'::jsonb end
  from public.preview_adoption_activation(private.cl07b_token_for(v_code)) p
  left join private.adoption_activations a on a.signup_code = v_code;
end $$;

-- Accepts through CL-07, then copies the report card's weight and spay/neuter
-- status onto a pet that has none recorded.
create function public.accept_adoption_signup_code(p_code text, p_link_existing_pet_id uuid default null)
returns table(result text, activation_id uuid, pet_id uuid, guardianship_id uuid, adoption_record_id uuid,
              conflict_reason text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_code text := private.cl07b_normalize_code(p_code);
  v_res record;
  v_card jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_code is null then
    return query select 'unavailable'::text, null::uuid, null::uuid, null::uuid, null::uuid, null::text;
    return;
  end if;
  select * into v_res from public.accept_adoption_activation(private.cl07b_token_for(v_code), p_link_existing_pet_id);
  if v_res.result in ('accepted', 'already_accepted') and v_res.pet_id is not null then
    select a.report_card into v_card from private.adoption_activations a where a.id = v_res.activation_id;
    update public.pets p
    set altered_status = coalesce(p.altered_status, v_card ->> 'altered_status'),
        weight_minor = case when p.weight_minor is null and v_card ? 'weight'
                            then round((v_card ->> 'weight')::numeric * 10)::integer else p.weight_minor end,
        weight_unit = case when p.weight_minor is null and v_card ? 'weight'
                           then v_card ->> 'weight_unit' else p.weight_unit end
    where p.id = v_res.pet_id and v_card is not null and v_card <> '{}'::jsonb;
  end if;
  return query select v_res.result, v_res.activation_id, v_res.pet_id, v_res.guardianship_id,
                      v_res.adoption_record_id, v_res.conflict_reason;
end $$;

-- The shelter's report card for a pet, for its Guardians.
create function public.pet_shelter_report_card(p_pet_id uuid)
returns table(shelter_name text, adoption_date date, report_card jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.is_active_guardian(p_pet_id, auth.uid(), array['primary', 'co_guardian']) then
    return;
  end if;
  return query
  select o.public_name, a.adoption_date, a.report_card
  from private.adoption_activations a
  join public.organizations o on o.id = a.shelter_organization_id
  where a.resulting_pet_id = p_pet_id and a.status = 'accepted' and a.report_card <> '{}'::jsonb
  order by a.accepted_at desc
  limit 1;
end $$;

-------------------------------------------------------------------------------
-- 5. Grants
-------------------------------------------------------------------------------
revoke all on function public.set_adoption_report_card(uuid, jsonb) from public, anon;
revoke all on function public.issue_adoption_signup_code(uuid) from public, anon;
revoke all on function public.list_adopted_out_pets(uuid) from public, anon;
revoke all on function public.preview_adoption_signup_code(text) from public, anon;
revoke all on function public.accept_adoption_signup_code(text, uuid) from public, anon;
revoke all on function public.pet_shelter_report_card(uuid) from public, anon;
grant execute on function public.set_adoption_report_card(uuid, jsonb) to authenticated;
grant execute on function public.issue_adoption_signup_code(uuid) to authenticated;
grant execute on function public.list_adopted_out_pets(uuid) to authenticated;
grant execute on function public.preview_adoption_signup_code(text) to authenticated;
grant execute on function public.accept_adoption_signup_code(text, uuid) to authenticated;
grant execute on function public.pet_shelter_report_card(uuid) to authenticated;

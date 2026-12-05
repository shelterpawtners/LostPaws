-- N1 EXPERIMENTAL CANDIDATE (#253): L3 successor. Local, disposable validation only.
-- Not approved for hosted apply, integration or activation.
--
-- Corrects the profile revision token that public.save_partner_profile
-- (L3, b157994) uses for stale-save protection. Verified gaps on L3:
--   1. A save that states a revision re-created a profile row that a legacy
--      direct DELETE removed after the read (M3 handoff finding).
--   2. organization_partner_profiles.updated_at had no server owner: the legacy
--      editor's direct upsert does not set it, so legacy profile edits left the
--      token unchanged; any writer could also set it to any value.
--   3. Legacy direct writes to the other saved sections (private contacts,
--      categories, social links, business hours and the three organization
--      contact columns) never changed the token.
--
-- Correction (additive; the application contract is unchanged):
--   * a stated revision means "update an existing profile": if the row is gone,
--     the save is refused as stale (40001) and nothing is re-created. A null
--     revision still means "create"; an existing row with a null revision keeps
--     L3's exact 22023 error, which M3 already treats as stale;
--   * the revision is server-owned: every insert and every update of a profile
--     row sets updated_at to a new, strictly increasing server time;
--   * every legacy write to a saved section advances the profile revision, so a
--     token read before that write becomes stale. The logo and every other
--     organization column do not (M3 keeps logo upload separate).
-- No grant, policy, RLS rule or existing writer is changed or revoked.

-------------------------------------------------------------------------------
-- 1. Server-owned, strictly increasing profile revision
-------------------------------------------------------------------------------
create function private.n1_profile_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.updated_at := clock_timestamp();
  else
    new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  end if;
  return new;
end $$;
revoke all on function private.n1_profile_revision() from public, anon, authenticated;

create trigger organization_partner_profiles_n1_revision
  before insert or update on public.organization_partner_profiles
  for each row execute function private.n1_profile_revision();

-------------------------------------------------------------------------------
-- 2. Section writes advance the revision
-------------------------------------------------------------------------------
-- Definer, so a legitimate legacy section write never fails on the profile's
-- own policy (for example an owner editing categories of a moderated profile).
-- It only re-touches the existing profile row; it never creates one and never
-- changes any other column. The revision trigger above sets the new value.
create function private.n1_advance_profile_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new uuid;
  v_old uuid;
begin
  if tg_table_name = 'organizations' then
    v_new := new.id;
  else
    if tg_op <> 'DELETE' then v_new := new.organization_id; end if;
    if tg_op <> 'INSERT' then v_old := old.organization_id; end if;
  end if;
  update public.organization_partner_profiles p set updated_at = p.updated_at
  where p.organization_id in (v_new, v_old);
  return null;
end $$;
revoke all on function private.n1_advance_profile_revision() from public, anon, authenticated;

create trigger organization_private_contacts_n1_revision
  after insert or update or delete on public.organization_private_contacts
  for each row execute function private.n1_advance_profile_revision();
create trigger organization_categories_n1_revision
  after insert or update or delete on public.organization_categories
  for each row execute function private.n1_advance_profile_revision();
create trigger organization_social_links_n1_revision
  after insert or update or delete on public.organization_social_links
  for each row execute function private.n1_advance_profile_revision();
create trigger organization_business_hours_n1_revision
  after insert or update or delete on public.organization_business_hours
  for each row execute function private.n1_advance_profile_revision();
create trigger organizations_n1_profile_revision
  after update of website_url, public_email, public_phone on public.organizations
  for each row
  when (old.website_url is distinct from new.website_url
        or old.public_email is distinct from new.public_email
        or old.public_phone is distinct from new.public_phone)
  execute function private.n1_advance_profile_revision();

-------------------------------------------------------------------------------
-- 3. save_partner_profile: a stated revision never re-creates a deleted row.
--    Same signature, grants and behavior otherwise (L3 b157994).
-------------------------------------------------------------------------------
create or replace function public.save_partner_profile(
  p_organization_id uuid,
  p_profile jsonb,
  p_expected_updated_at timestamptz default null,
  p_publication text default null
) returns table(profile_updated_at timestamptz, publication_status text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_profile jsonb := coalesce(p_profile, '{}'::jsonb);
  v_key text;
  v_copy_keys constant text[] := array['public_description','public_about','business_model','public_booking_url',
    'public_order_url','public_service_area','species_served'];
  v_section_keys constant text[] := array['social_links','hours','organization','contacts','categories'];
  v_needs_admin boolean;
  v_row public.organization_partner_profiles;
  v_existed boolean;
  v_categories uuid[];
  v_bad uuid;
  v_sections text[] := '{}';
  v_now timestamptz := clock_timestamp();
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if jsonb_typeof(v_profile) <> 'object' then
    raise exception 'Profile must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(v_profile) loop
    if not (v_key = any(v_copy_keys) or v_key = any(v_section_keys)) then
      raise exception 'Unsupported profile field: %', v_key using errcode = '22023';
    end if;
  end loop;
  if p_publication is not null and p_publication not in ('publish','unpublish') then
    raise exception 'Unknown publication action' using errcode = '22023';
  end if;

  -- Authorize every requested section before any write.
  v_needs_admin := v_profile ?| array['organization','contacts','categories'];
  if not private.can_manage_org(p_organization_id,
       case when v_needs_admin then array['owner','administrator'] else array['owner','administrator','publisher'] end)
     or not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;

  -- Serialize saves per organization and check the revision the caller read.
  insert into public.organization_partner_profiles(organization_id)
  values (p_organization_id)
  on conflict (organization_id) do nothing;
  v_existed := not found;
  select p.* into v_row from public.organization_partner_profiles p
  where p.organization_id = p_organization_id for update;
  if not v_existed and p_expected_updated_at is not null then
    -- N1: the caller read an existing profile (it states a revision), but the
    -- row is gone: it was deleted after the read. Never re-create it from a
    -- stale snapshot. The error rolls back the row inserted above.
    raise exception 'The profile changed since it was read' using errcode = '40001';
  end if;
  if v_existed then
    if p_expected_updated_at is null then
      raise exception 'A save of an existing profile states the revision it read' using errcode = '22023';
    end if;
    if p_expected_updated_at <> v_row.updated_at then
      raise exception 'The profile changed since it was read' using errcode = '40001';
    end if;
  end if;
  if p_publication is not null and v_row.publication_status in ('suspended','removed') then
    raise exception 'A suspended or removed profile cannot change its publication here' using errcode = '42501';
  end if;

  -- Copy fields
  if v_profile ?| v_copy_keys then
    if v_profile ? 'species_served' and jsonb_typeof(v_profile->'species_served') not in ('array','null') then
      raise exception 'species_served must be an array' using errcode = '22023';
    end if;
    update public.organization_partner_profiles p set
      public_description = case when v_profile ? 'public_description' then nullif(btrim(v_profile->>'public_description'), '') else p.public_description end,
      public_about = case when v_profile ? 'public_about' then nullif(btrim(v_profile->>'public_about'), '') else p.public_about end,
      business_model = case when v_profile ? 'business_model' then coalesce(v_profile->>'business_model', 'physical') else p.business_model end,
      public_booking_url = case when v_profile ? 'public_booking_url' then nullif(btrim(v_profile->>'public_booking_url'), '') else p.public_booking_url end,
      public_order_url = case when v_profile ? 'public_order_url' then nullif(btrim(v_profile->>'public_order_url'), '') else p.public_order_url end,
      public_service_area = case when v_profile ? 'public_service_area' then nullif(btrim(v_profile->>'public_service_area'), '') else p.public_service_area end,
      species_served = case when v_profile ? 'species_served' then
        coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(coalesce(v_profile->'species_served', '[]'::jsonb)) x
                  where btrim(x) <> ''), '{}') else p.species_served end
    where p.organization_id = p_organization_id;
    v_sections := array_append(v_sections, 'copy');
  end if;

  -- Organization public contact fields (allowlist only)
  if v_profile ? 'organization' then
    if jsonb_typeof(v_profile->'organization') <> 'object' then
      raise exception 'organization must be an object' using errcode = '22023';
    end if;
    for v_key in select jsonb_object_keys(v_profile->'organization') loop
      if v_key not in ('website_url','public_email','public_phone') then
        raise exception 'Unsupported organization field: %', v_key using errcode = '22023';
      end if;
    end loop;
    update public.organizations o set
      website_url = case when v_profile->'organization' ? 'website_url' then nullif(btrim(v_profile->'organization'->>'website_url'), '') else o.website_url end,
      public_email = case when v_profile->'organization' ? 'public_email' then nullif(btrim(v_profile->'organization'->>'public_email'), '') else o.public_email end,
      public_phone = case when v_profile->'organization' ? 'public_phone' then nullif(btrim(v_profile->'organization'->>'public_phone'), '') else o.public_phone end,
      updated_at = now()
    where o.id = p_organization_id;
    v_sections := array_append(v_sections, 'organization');
  end if;

  -- Private contacts
  if v_profile ? 'contacts' then
    if jsonb_typeof(v_profile->'contacts') <> 'object' then
      raise exception 'contacts must be an object' using errcode = '22023';
    end if;
    for v_key in select jsonb_object_keys(v_profile->'contacts') loop
      if v_key not in ('primary_contact_name','primary_contact_email','primary_contact_phone',
                       'operational_contact_name','operational_contact_email','operational_contact_phone') then
        raise exception 'Unsupported contact field: %', v_key using errcode = '22023';
      end if;
    end loop;
    insert into public.organization_private_contacts as c(
      organization_id, primary_contact_name, primary_contact_email, primary_contact_phone,
      operational_contact_name, operational_contact_email, operational_contact_phone, updated_at
    ) values (
      p_organization_id,
      nullif(btrim(v_profile->'contacts'->>'primary_contact_name'), ''),
      nullif(btrim(v_profile->'contacts'->>'primary_contact_email'), ''),
      nullif(btrim(v_profile->'contacts'->>'primary_contact_phone'), ''),
      nullif(btrim(v_profile->'contacts'->>'operational_contact_name'), ''),
      nullif(btrim(v_profile->'contacts'->>'operational_contact_email'), ''),
      nullif(btrim(v_profile->'contacts'->>'operational_contact_phone'), ''),
      now()
    )
    on conflict (organization_id) do update set
      primary_contact_name = excluded.primary_contact_name,
      primary_contact_email = excluded.primary_contact_email,
      primary_contact_phone = excluded.primary_contact_phone,
      operational_contact_name = excluded.operational_contact_name,
      operational_contact_email = excluded.operational_contact_email,
      operational_contact_phone = excluded.operational_contact_phone,
      updated_at = excluded.updated_at;
    v_sections := array_append(v_sections, 'contacts');
  end if;

  -- Categories: replace the set by difference, so unchanged assignments keep
  -- their row (is_primary, assigned_by, assigned_at) and are not re-inserted.
  if v_profile ? 'categories' then
    if jsonb_typeof(v_profile->'categories') <> 'array' then
      raise exception 'categories must be an array of category ids' using errcode = '22023';
    end if;
    begin
      select coalesce(array_agg(distinct x::uuid), '{}') into v_categories
      from jsonb_array_elements_text(v_profile->'categories') x;
    exception when invalid_text_representation then
      raise exception 'categories must be an array of category ids' using errcode = '22023';
    end;
    if cardinality(v_categories) > 20 then
      raise exception 'Too many categories' using errcode = '22023';
    end if;
    -- Newly added categories must exist and be active. Kept assignments are
    -- preserved even if their category was retired later.
    select c into v_bad from unnest(v_categories) c
    where not exists (select 1 from public.organization_categories oc
                      where oc.organization_id = p_organization_id and oc.category_id = c)
      and not exists (select 1 from public.partner_categories pc where pc.id = c and pc.is_active)
    limit 1;
    if v_bad is not null then
      raise exception 'Unknown or retired category' using errcode = '22023';
    end if;
    delete from public.organization_categories oc
    where oc.organization_id = p_organization_id and not (oc.category_id = any(v_categories));
    -- Insert only genuinely new assignments. ON CONFLICT alone is not enough:
    -- BEFORE INSERT triggers (such as a side guard) would still fire for rows
    -- that already exist. Saves are serialized by the profile row lock above.
    insert into public.organization_categories(organization_id, category_id, assigned_by)
    select p_organization_id, c, v_uid from unnest(v_categories) c
    where not exists (select 1 from public.organization_categories oc
                      where oc.organization_id = p_organization_id and oc.category_id = c)
    on conflict (organization_id, category_id) do nothing;
    v_sections := array_append(v_sections, 'categories');
  end if;

  -- Social links (replace the set; table checks validate platform and URL)
  if v_profile ? 'social_links' then
    if jsonb_typeof(v_profile->'social_links') <> 'array' then
      raise exception 'social_links must be an array' using errcode = '22023';
    end if;
    delete from public.organization_social_links s where s.organization_id = p_organization_id;
    insert into public.organization_social_links(organization_id, platform, url, label)
    select p_organization_id, x->>'platform', btrim(x->>'url'), nullif(btrim(x->>'label'), '')
    from jsonb_array_elements(v_profile->'social_links') x
    where nullif(btrim(x->>'url'), '') is not null;
    v_sections := array_append(v_sections, 'social_links');
  end if;

  -- Business hours (replace the set; table checks validate each day)
  if v_profile ? 'hours' then
    if jsonb_typeof(v_profile->'hours') <> 'array' then
      raise exception 'hours must be an array' using errcode = '22023';
    end if;
    delete from public.organization_business_hours h where h.organization_id = p_organization_id;
    insert into public.organization_business_hours(organization_id, day_of_week, opens_at, closes_at, is_closed)
    select p_organization_id, (x->>'day_of_week')::smallint,
           case when coalesce((x->>'is_closed')::boolean, false) then null else (x->>'opens_at')::time end,
           case when coalesce((x->>'is_closed')::boolean, false) then null else (x->>'closes_at')::time end,
           coalesce((x->>'is_closed')::boolean, false)
    from jsonb_array_elements(v_profile->'hours') x;
    v_sections := array_append(v_sections, 'hours');
  end if;

  update public.organization_partner_profiles p set updated_at = v_now
  where p.organization_id = p_organization_id;

  if p_publication = 'publish' then
    -- Reuses the existing publish validation and state change.
    perform public.publish_partner_profile(p_organization_id);
    update public.organization_partner_profiles p set updated_at = v_now
    where p.organization_id = p_organization_id;
  elsif p_publication = 'unpublish' then
    update public.organization_partner_profiles p set publication_status = 'unpublished', updated_at = v_now
    where p.organization_id = p_organization_id;
  end if;

  select p.* into v_row from public.organization_partner_profiles p where p.organization_id = p_organization_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'partner_profile.save', 'organization', p_organization_id, 'success',
          jsonb_build_object('sections', to_jsonb(v_sections), 'publication', p_publication,
                             'publication_status', v_row.publication_status, 'created', not v_existed));
  return query select v_row.updated_at, v_row.publication_status;
end $$;
-- CREATE OR REPLACE keeps L3's grants; restate them so the result is explicit.
revoke all on function public.save_partner_profile(uuid, jsonb, timestamptz, text) from public, anon;
grant execute on function public.save_partner_profile(uuid, jsonb, timestamptz, text) to authenticated;

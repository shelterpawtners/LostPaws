-- #607: one photo of a pet in a shelter's care, shown on its "I'm adoptable" page.
--
-- The file lives in the private bucket shelter-pet-photos at
-- {shelter organization}/{shelter pet}/{random id}.jpg. The custody record
-- names the photo in use. It is one of the certified facts: changing it asks
-- for a new certification, and files are never overwritten, so the public only
-- sees the file a staff member certified.
--
-- Who can open a file: that shelter's active staff and administrators, always.
-- Everyone else, only the certified photo of a pet offered for adoption right
-- now, checked on every request. Visitors cannot list the bucket or make a
-- signed link, because a link would outlive the adoption.
--
-- After adoption or withdrawal the photo stays with the shelter's frozen record
-- and nobody outside the shelter can open it. It does not move to the Guardian.
-- The app re-encodes a photo before upload, which drops its location data; the
-- database cannot look inside a file.

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('shelter-pet-photos', 'shelter-pet-photos', false, 5242880, array['image/jpeg']);

alter table private.shelter_pets add column photo_path text,
  add constraint shelter_pets_photo_path check (photo_path is null or
    (starts_with(photo_path, shelter_organization_id::text || '/' || id::text || '/')
     and photo_path ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/){2}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'));
comment on column private.shelter_pets.photo_path is
  'The photo in use: an object in the private bucket shelter-pet-photos. A certified fact; set only by set_shelter_pet_photo.';

-------------------------------------------------------------------------------
-- 1. One rule for "offered for adoption now", for the page and its photo
-------------------------------------------------------------------------------
-- The certified facts, or null. Conditions as S6.
create function private.adoptable_facts(p_shelter_pet_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select x.pet_facts
  from private.shelter_pets s
  join public.organizations o on o.id = s.shelter_organization_id
  join public.pets p on p.id = s.pet_id
  join public.pawsport_certificates k on k.shelter_pet_id = s.id
  -- Certified as the facts stand now.
  join lateral (select c.pet_facts from private.shelter_pet_certifications c
                where c.shelter_pet_id = s.id and c.facts_revision = s.facts_revision
                order by c.certified_at desc limit 1) x on true
  where s.id = p_shelter_pet_id and s.custody_status = 'in_care' and s.adoptable_at is not null
    and private.s1_certificate_stands(k) and not k.is_demo
    and not s.is_demo and not p.is_demo and p.record_status = 'active' and p.life_status = 'living'
    and o.status = 'active' and o.verified_at is not null and not coalesce(o.is_demo, false)
    and o.organization_type_code in ('shelter', 'rescue')
    -- A named Guardian takes the pet off the list until the invitation ends.
    and not exists (select 1 from private.adoption_activations a
                    where a.shelter_pet_id = s.id
                      and (a.status in ('staged', 'conflict', 'accepted')
                           or (a.status = 'invited' and coalesce(a.expires_at > now(), true))))
$$;

-- As S6, with the photo.
drop function public.public_adoptable_pet(text);
create function public.public_adoptable_pet(p_ref text)
returns table(shelter_name text, pet_name text, species text, breed text, sex text, birth_year integer,
              photo_path text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_key text := private.p1c_verify_caller_key();
  v_ref text := btrim(coalesce(left(p_ref, 40), ''));
  v_norm text := upper(regexp_replace(v_ref, '[^A-Za-z0-9]', '', 'g'));
  v_cert public.pawsport_certificates;
begin
  -- The caller's own limit comes first, as for every code check.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p1c_verify:' || v_key, 0));
  if (select count(*) from private.audit_events a
      where a.action = 'pawsport.verify_rejected' and a.created_at > now() - interval '15 minutes'
        and a.context ->> 'caller' = v_key) >= 10 then
    raise exception 'Too many incorrect codes. Wait a few minutes and try again.' using errcode = 'P0001',
      hint = 'too_many_attempts';
  end if;
  if v_norm ~ '^SC[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.certificate_code = 'SC-' || substr(v_norm, 3, 4) || '-' || substr(v_norm, 7, 4)
      and not c.is_demo;
  elsif v_ref ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    select c.* into v_cert from public.pawsport_certificates c
    where c.pet_id = v_ref::uuid and not c.is_demo
    order by private.s1_certificate_stands(c) desc, c.issued_at desc
    limit 1;
  end if;
  -- The site-wide limit applies only to a reference that finds no card, so
  -- other people's wrong codes never block a real one.
  if v_cert.id is null then
    perform private.p1c_assert_verify_allowed(v_key);
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values ((select auth.uid()), 'pawsport.verify_rejected', 'pawsport_certificate', null, 'rejected',
            jsonb_build_object('caller', v_key));
    return;
  end if;
  return query
  select v_cert.shelter_name, f.facts ->> 'pet_name', f.facts ->> 'species', f.facts ->> 'breed', f.facts ->> 'sex',
         extract(year from (f.facts ->> 'approximate_birth_date')::date)::integer, f.facts ->> 'photo_path'
  from (select private.adoptable_facts(v_cert.shelter_pet_id) as facts) f
  where f.facts is not null;
end $$;

-------------------------------------------------------------------------------
-- 2. Who may add, open and remove files
-------------------------------------------------------------------------------
create function private.shelter_photo_staff(p_name text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.shelter_pets s
    where s.id::text = split_part(p_name, '/', 2) and s.shelter_organization_id::text = split_part(p_name, '/', 1)
      and p_name ~ '^[^/]+/[^/]+/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
      and case p_action
        when 'open' then private.cl07_is_shelter_member(s.shelter_organization_id, auth.uid())
                         or coalesce(private.is_platform_admin(), false)
        when 'add' then private.cl07_is_shelter_member(s.shelter_organization_id, auth.uid())
                        and s.custody_status = 'in_care'
        -- The photo in use is changed or cleared first.
        when 'remove' then private.cl07_is_shelter_member(s.shelter_organization_id, auth.uid())
                           and s.photo_path is distinct from p_name
        else false end)
$$;

create function private.shelter_photo_public(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  -- Only a direct download, never a listing or a signed link.
  select coalesce(current_setting('storage.operation', true), '')
           in ('storage.object.get_authenticated', 'object.get_authenticated')
    and coalesce((select private.adoptable_facts(s.id) ->> 'photo_path' = p_name
                  from private.shelter_pets s where s.photo_path = p_name), false)
$$;
create unique index shelter_pets_photo on private.shelter_pets(photo_path) where photo_path is not null;

-- No update policy: a file is never replaced, moved or overwritten.
create policy shelter_pet_photo_staff_add on storage.objects for insert to authenticated
  with check (bucket_id = 'shelter-pet-photos' and private.shelter_photo_staff(name, 'add'));
create policy shelter_pet_photo_staff_open on storage.objects for select to authenticated
  using (bucket_id = 'shelter-pet-photos' and private.shelter_photo_staff(name, 'open'));
create policy shelter_pet_photo_staff_remove on storage.objects for delete to authenticated
  using (bucket_id = 'shelter-pet-photos' and private.shelter_photo_staff(name, 'remove'));
create policy shelter_pet_photo_public_open on storage.objects for select to anon, authenticated
  using (bucket_id = 'shelter-pet-photos' and private.shelter_photo_public(name));

-------------------------------------------------------------------------------
-- 3. Shelter commands
-------------------------------------------------------------------------------
-- Puts an uploaded photo in use, or clears it with null. The caller then
-- removes previous_photo_path from the bucket.
create function public.set_shelter_pet_photo(p_shelter_pet_id uuid, p_photo_path text)
returns table(shelter_pet_id uuid, photo_path text, previous_photo_path text, changed boolean, needs_recertify boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_changed boolean := v_sp.photo_path is distinct from p_photo_path;
begin
  if v_changed then
    if p_photo_path is not null and (
         not starts_with(p_photo_path, v_sp.shelter_organization_id::text || '/' || v_sp.id::text || '/')
         or not private.shelter_photo_staff(p_photo_path, 'open')
         or not exists (select 1 from storage.objects f where f.bucket_id = 'shelter-pet-photos' and f.name = p_photo_path)) then
      raise exception 'Upload the photo first' using errcode = '22023', hint = 'photo_not_found';
    end if;
    update private.shelter_pets s
    set photo_path = p_photo_path, facts_revision = s.facts_revision + 1
    where s.id = v_sp.id;
    perform private.s1_audit(auth.uid(), case when p_photo_path is null then 'photo_removed' else 'photo_set' end, v_sp.id);
  end if;
  return query select v_sp.id, p_photo_path, case when v_changed then v_sp.photo_path end, v_changed,
    exists (select 1 from private.shelter_pet_certifications c where c.shelter_pet_id = v_sp.id)
    and not exists (select 1 from private.shelter_pet_certifications c
                    where c.shelter_pet_id = v_sp.id and c.facts_revision = v_sp.facts_revision + v_changed::integer);
end $$;

-- As S1, with the photo among the certified facts.
create or replace function public.certify_shelter_pet(p_shelter_pet_id uuid, p_statement_version text, p_health_facts jsonb default '[]'::jsonb)
returns table(certification_id uuid, certified_at timestamptz, statement_version text, health_facts jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_sp private.shelter_pets := private.s1_lock_for_staff(p_shelter_pet_id);
  v_health jsonb := private.s1_parse_health_facts(p_health_facts);
  v_cert private.shelter_pet_certifications;
begin
  if not exists (select 1 from private.shelter_certification_statements t
                 where t.version = p_statement_version and t.is_active) then
    raise exception 'Unknown certification statement' using errcode = '22023';
  end if;
  insert into private.shelter_pet_certifications(shelter_pet_id, certified_by, statement_version, facts_revision,
                                                 pet_facts, report_card, health_facts)
  values (v_sp.id, auth.uid(), p_statement_version, v_sp.facts_revision,
          jsonb_strip_nulls(jsonb_build_object('pet_name', v_sp.pet_name, 'species', v_sp.species, 'breed', v_sp.breed,
            'sex', v_sp.sex, 'approximate_birth_date', v_sp.approximate_birth_date, 'photo_path', v_sp.photo_path)),
          v_sp.report_card, v_health)
  returning * into v_cert;
  perform private.s1_audit(auth.uid(), 'certified', v_sp.id,
    jsonb_build_object('certification_id', v_cert.id, 'statement_version', v_cert.statement_version));
  return query select v_cert.id, v_cert.certified_at, v_cert.statement_version, v_cert.health_facts;
end $$;

-- As S1, with the photo.
drop function public.list_shelter_pets(uuid, text, text, text, integer, integer);
create function public.list_shelter_pets(
  p_shelter_organization_id uuid default null, p_pet_status text default null, p_invite_status text default null,
  p_search text default null, p_limit integer default 50, p_offset integer default 0
) returns table(
  shelter_pet_id uuid, pet_id uuid, shelter_organization_id uuid, shelter_name text,
  pet_status text, invite_status text,
  pet_name text, species text, breed text, sex text, approximate_birth_date date, microchip_number text, source_animal_id text,
  report_card jsonb, report_card_updated_at timestamptz, photo_path text,
  certified_at timestamptz, certified_by_name text, statement_version text, health_facts jsonb, needs_recertify boolean,
  certificate_code text, certificate_stands boolean, pawsport_number text,
  activation_id uuid, adopter_name text, adopter_email text, adoption_date date,
  signup_code text, invited_at timestamptz, reminder_sent_at timestamptz, expires_at timestamptz, adopted_at timestamptz,
  can_edit boolean, can_set_adoptable boolean, can_name_guardian boolean, can_send boolean, can_remind boolean,
  can_issue_code boolean, can_correct_email boolean, can_withdraw_invite boolean, can_withdraw_pet boolean,
  created_at timestamptz, updated_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_admin boolean := coalesce(private.is_platform_admin(), false);
  v_member boolean := coalesce(private.cl07_is_shelter_member(p_shelter_organization_id, auth.uid()), false);
  v_search text := nullif(lower(btrim(p_search)), '');
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not v_admin and not v_member then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
  if p_pet_status is not null
     and p_pet_status not in ('draft', 'adoptable', 'waiting_for_guardian', 'adopted', 'withdrawn') then
    raise exception 'Unknown pet status' using errcode = '22023';
  end if;
  if p_invite_status is not null and p_invite_status not in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed',
       'declined', 'expired', 'needs_review', 'accepted', 'withdrawn') then
    raise exception 'Unknown invite status' using errcode = '22023';
  end if;
  return query
  with base as (
    select s as sp, o.public_name as org_name, a as act, i.status as inv, r.id as rem,
           private.s1_invite_status(a.status, a.expires_at, i.status) as invite,
           case when v_admin or a.status is distinct from 'accepted' then a.adopter_name end as who,
           case when v_admin or a.status is distinct from 'accepted' then a.adopter_email end as mail
    from private.shelter_pets s
    join public.organizations o on o.id = s.shelter_organization_id
    left join lateral (select x.* from private.adoption_activations x
                       where x.shelter_pet_id = s.id order by x.created_at desc, x.id limit 1) a on true
    left join private.adoption_activation_deliveries i on i.activation_id = a.id and i.delivery_kind = 'invitation'
    left join private.adoption_activation_deliveries r on r.activation_id = a.id and r.delivery_kind = 'reminder'
    where p_shelter_organization_id is null or s.shelter_organization_id = p_shelter_organization_id
  ), staged as (
    select b.*, case
        when (b.sp).custody_status <> 'in_care' then (b.sp).custody_status
        when b.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed', 'needs_review') then 'waiting_for_guardian'
        when (b.sp).adoptable_at is not null then 'adoptable'
        else 'draft' end as stage
    from base b
  ), page as (
    select t.*, count(*) over () as n
    from staged t
    where (p_pet_status is null or t.stage = p_pet_status)
      and (p_invite_status is null or t.invite = p_invite_status)
      and (v_search is null or strpos(lower(concat_ws(' ', (t.sp).pet_name, (t.sp).source_animal_id, (t.sp).microchip_number,
             t.org_name, t.who, t.mail)), v_search) > 0)
    order by (t.sp).created_at desc, (t.sp).id
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)
  )
  select (g.sp).id, (g.sp).pet_id, (g.sp).shelter_organization_id, g.org_name, g.stage, g.invite,
    (g.sp).pet_name, (g.sp).species, (g.sp).breed, (g.sp).sex, (g.sp).approximate_birth_date, (g.sp).microchip_number,
    (g.sp).source_animal_id, (g.sp).report_card, (g.sp).report_card_updated_at, (g.sp).photo_path,
    c.certified_at, nullif(btrim(f.full_name), ''), c.statement_version, c.health_facts,
    coalesce(c.facts_revision <> (g.sp).facts_revision, false),
    k.certificate_code, private.s1_certificate_stands(k), n.pawsport_number,
    (g.act).id, g.who, g.mail, (g.act).adoption_date,
    case when g.invite in ('code_issued', 'sending', 'sent', 'email_failed') and t.used_at is null and t.revoked_at is null
              and t.expires_at > now() then (g.act).signup_code end,
    (g.act).invited_at, (g.act).reminder_sent_at, (g.act).expires_at, (g.act).accepted_at,
    v_member and (g.sp).custody_status = 'in_care',
    v_member and (g.sp).custody_status = 'in_care' and coalesce(c.facts_revision = (g.sp).facts_revision, false),
    v_member and g.stage in ('draft', 'adoptable'),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'email_failed'), false),
    v_member and coalesce(g.invite = 'sent' and g.rem is null, false),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed'), false),
    v_member and coalesce(g.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed'), false),
    v_member and g.stage = 'waiting_for_guardian',
    v_member and (g.sp).custody_status = 'in_care',
    (g.sp).created_at, (g.sp).updated_at, g.n
  from page g
  left join lateral (select x.* from private.shelter_pet_certifications x
                     where x.shelter_pet_id = (g.sp).id order by x.certified_at desc, x.id limit 1) c on true
  left join public.profiles f on f.id = c.certified_by
  left join lateral (select x.* from public.pawsport_certificates x
                     where x.shelter_pet_id = (g.sp).id
                        or (x.adoption_record_id = (g.act).adoption_record_id)
                     order by private.s1_certificate_stands(x) desc, x.issued_at desc limit 1) k on true
  left join public.pawsport_numbers n on n.pet_id = (g.sp).pet_id
  left join private.secure_tokens t on t.id = (g.act).signup_code_token_id
  order by (g.sp).created_at desc, (g.sp).id;
end $$;

-------------------------------------------------------------------------------
-- 4. Grants
-------------------------------------------------------------------------------
revoke all on function private.adoptable_facts(uuid) from public, anon, authenticated;
revoke all on function private.shelter_photo_staff(text, text), private.shelter_photo_public(text) from public, anon, authenticated;
-- Storage policies run as the caller.
grant execute on function private.shelter_photo_staff(text, text) to authenticated;
grant execute on function private.shelter_photo_public(text) to anon, authenticated;
revoke all on function public.set_shelter_pet_photo(uuid, text),
  public.list_shelter_pets(uuid, text, text, text, integer, integer) from public, anon;
grant execute on function public.set_shelter_pet_photo(uuid, text),
  public.list_shelter_pets(uuid, text, text, text, integer, integer) to authenticated;
revoke all on function public.public_adoptable_pet(text) from public;
grant execute on function public.public_adoptable_pet(text) to anon, authenticated;
comment on function public.public_adoptable_pet(text) is
  '#607 S6: certified facts and photo path of a shelter pet currently offered for adoption, else no row. Never the full birth date, identifiers, health, report card, contact or Guardian data. Attempt-limited.';
comment on function public.set_shelter_pet_photo(uuid, text) is
  '#607: active staff of the shelter holding the pet put an uploaded photo in use, or clear it with null. A certified fact.';
comment on function public.list_shelter_pets(uuid, text, text, text, integer, integer) is
  '#607 S1: shelter pets with card, certification, photo and invitation state. One shelter for its active members; every shelter (null organization) for platform administrators. Never returns the adopter to the shelter once the pet is adopted.';

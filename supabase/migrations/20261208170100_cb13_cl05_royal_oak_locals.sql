-- R5 CB13 (#442): CL-05 community programs and the Royal Oak Locals pilot.
-- Contract: docs/data/COMMUNITY-PROGRAMS-CL-05.md (approved on #400), with the
-- founder decisions of 2026-12-08 on #400:
--   P-CL05-1  ShelterPawtners starts and runs Royal Oak Locals. A local resident
--             or business can later "adopt" it as steward: an administrator
--             membership granted by ShelterPawtners, with a public "Run by"
--             credit. Either side can end it; ShelterPawtners stays an
--             administrator.
--   P-CL05-2  No participant roles.
--   P-CL05-3  No wording implying city or civic endorsement. Public program
--             text (name, summary, area) is platform-controlled; a steward
--             cannot change what the public pages say about the program.
--
-- Shape (option A of the contract): a program is an `organizations` row of
-- kind `community_program`; participation is an `organization_relationships`
-- row `community_participant` (participant -> program). Changes go only
-- through the RPCs below. Two additions to the contract:
--   * `community_programs` registry (slug, name, summary, service area). It is
--     the reference data a migration can seed: an organization needs an
--     accountable creator, so a platform administrator provisions the program
--     organization once with `provision_community_program('royal-oak')`.
--     Geography lives on the registry row, not in `organization_locations`.
--   * `community_program_stewardships`: append-oriented stewardship history.

-------------------------------------------------------------------------------
-- 1. Reference rows
-------------------------------------------------------------------------------
insert into public.organization_types(code, label, description) values
  ('community_program', 'Community program', 'A local program run on the platform, such as Royal Oak Locals. Never a business.')
on conflict (code) do update set label = excluded.label, description = excluded.description;

insert into public.organization_relationship_types(code, label, is_directional) values
  ('community_participant', 'Community participant', true)
on conflict (code) do update set label = excluded.label, is_directional = excluded.is_directional;

-- A directory listing is a business that has not joined; never a program.
alter table public.organization_directory_listings
  add constraint organization_directory_listings_not_program check (organization_type_code <> 'community_program');

-------------------------------------------------------------------------------
-- 2. Program registry (reference data) and the Royal Oak seed
-------------------------------------------------------------------------------
create table public.community_programs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  summary text not null check (char_length(btrim(summary)) between 1 and 500),
  service_city text not null check (char_length(btrim(service_city)) between 1 and 120),
  service_state text not null check (service_state ~ '^[A-Z]{2}$'),
  service_postal_codes text[] not null default '{}' check (array_position(service_postal_codes, null) is null),
  organization_id uuid unique references public.organizations(id),
  status text not null default 'planned' check (status in ('planned', 'active', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'planned' or organization_id is not null)
);
create trigger community_programs_touch before update on public.community_programs
  for each row execute function private.touch();
alter table public.community_programs enable row level security;
revoke all on public.community_programs from public, anon, authenticated;
grant select on public.community_programs to authenticated;

insert into public.community_programs(slug, name, summary, service_city, service_state, service_postal_codes) values
  ('royal-oak', 'Royal Oak Locals',
   'Pet resources in Royal Oak, Michigan, and the local businesses that support shelter pet adoption.',
   'Royal Oak', 'MI', array['48067', '48073'])
on conflict (slug) do nothing;

-------------------------------------------------------------------------------
-- 3. Stewardship history
-------------------------------------------------------------------------------
create table public.community_program_stewardships (
  id uuid primary key default gen_random_uuid(),
  program_organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Cleared if the account is deleted; its membership goes with it, so the
  -- public credit stops showing.
  steward_user_id uuid references public.profiles(id) on delete set null,
  steward_organization_id uuid references public.organizations(id) on delete set null,
  public_credit text not null check (char_length(btrim(public_credit)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'ended')),
  starts_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references public.profiles(id) on delete set null,
  end_reason text check (end_reason is null or char_length(end_reason) <= 500),
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((status = 'active') = (ended_at is null))
);
create unique index community_program_one_active_steward
  on public.community_program_stewardships(program_organization_id) where status = 'active';
create index community_program_stewardships_user_idx on public.community_program_stewardships(steward_user_id);
alter table public.community_program_stewardships enable row level security;
revoke all on public.community_program_stewardships from public, anon, authenticated;
grant select on public.community_program_stewardships to authenticated;

-------------------------------------------------------------------------------
-- 4. Helpers
-------------------------------------------------------------------------------
create function private.is_community_program(p_organization_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organizations
                 where id = p_organization_id and organization_type_code = 'community_program')
$$;
revoke all on function private.is_community_program(uuid) from public, anon;
grant execute on function private.is_community_program(uuid) to authenticated;

-- The registry row of an active, provisioned program, by its organization id.
create function private.cl05_active_program(p_program_id uuid) returns public.community_programs
language sql stable security definer set search_path = '' as $$
  select cp.*
  from public.community_programs cp
  join public.organizations o on o.id = cp.organization_id
  where cp.organization_id = p_program_id and cp.status = 'active' and o.status = 'active' and not o.is_demo
$$;
revoke all on function private.cl05_active_program(uuid) from public, anon, authenticated;

create function private.is_active_community_participant(p_organization_id uuid, p_program_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_relationships r
    join public.community_programs cp on cp.organization_id = r.target_organization_id and cp.status = 'active'
    join public.organizations po on po.id = cp.organization_id and po.status = 'active' and not po.is_demo
    where r.source_organization_id = p_organization_id
      and r.target_organization_id = p_program_id
      and r.relationship_type_code = 'community_participant'
      and r.status = 'active'
  )
$$;
revoke all on function private.is_active_community_participant(uuid, uuid) from public, anon, authenticated;

-- A business that may take part: active, real, not itself a program.
create function private.cl05_require_participant_org(p_organization_id uuid) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_org public.organizations;
begin
  select * into v_org from public.organizations where id = p_organization_id;
  if not found then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  if v_org.organization_type_code = 'community_program' then
    raise exception 'A program cannot join a program' using errcode = '22023', hint = 'program_organization';
  end if;
  if v_org.is_demo then
    raise exception 'Demo organizations cannot join a program' using errcode = '22023', hint = 'demo_organization';
  end if;
  if v_org.status <> 'active' then
    raise exception 'The organization must be active to join a program' using errcode = '23514', hint = 'organization_inactive';
  end if;
end $$;
revoke all on function private.cl05_require_participant_org(uuid) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 5. Row security and guards
-------------------------------------------------------------------------------
create policy community_programs_read on public.community_programs for select to authenticated
  using (private.is_platform_admin() or (organization_id is not null and private.can_manage_org(organization_id)));

create policy community_program_stewardships_read on public.community_program_stewardships for select to authenticated
  using (private.is_platform_admin() or steward_user_id = (select auth.uid())
         or private.can_manage_org(program_organization_id));

-- Today `relationships_manage` lets a source organization write any
-- relationship. Participation changes only through the RPCs, so a business
-- cannot declare itself part of a program.
create policy relationships_no_direct_community_insert on public.organization_relationships
  as restrictive for insert to authenticated
  with check (relationship_type_code <> 'community_participant');
create policy relationships_no_direct_community_update on public.organization_relationships
  as restrictive for update to authenticated
  using (relationship_type_code <> 'community_participant')
  with check (relationship_type_code <> 'community_participant');
create policy relationships_no_direct_community_delete on public.organization_relationships
  as restrictive for delete to authenticated
  using (relationship_type_code <> 'community_participant');

-- Who started a participation, so the other side decides.
alter table public.organization_relationships
  add column initiated_by_side text check (initiated_by_side in ('source', 'target')),
  add constraint organization_relationships_participant_initiator
    check (relationship_type_code <> 'community_participant' or initiated_by_side is not null);
create unique index community_participation_open_once
  on public.organization_relationships(source_organization_id, target_organization_id)
  where relationship_type_code = 'community_participant' and status in ('pending', 'active');

-- Only the platform creates programs.
create policy organizations_program_platform_only on public.organizations
  as restrictive for insert to authenticated
  with check (organization_type::text <> 'community_program'
              and organization_type_code is distinct from 'community_program');

-- Program memberships change only through the stewardship RPCs, so a steward
-- cannot remove ShelterPawtners or add administrators.
create policy memberships_program_platform_only_insert on public.organization_memberships
  as restrictive for insert to authenticated
  with check (not private.is_community_program(organization_id) or private.is_platform_admin());
create policy memberships_program_platform_only_update on public.organization_memberships
  as restrictive for update to authenticated
  using (not private.is_community_program(organization_id) or private.is_platform_admin())
  with check (not private.is_community_program(organization_id) or private.is_platform_admin());
create policy memberships_program_platform_only_delete on public.organization_memberships
  as restrictive for delete to authenticated
  using (not private.is_community_program(organization_id) or private.is_platform_admin());

-- A program is never a business: no partner profile (so never in the partner
-- directory or on a business page). Offers are already refused: a market side
-- activates only for `pet_business` and `rave_vendor`.
create function private.cl05_refuse_program_partner_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if private.is_community_program(new.organization_id) then
    raise exception 'A community program cannot have a business profile' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.cl05_refuse_program_partner_profile() from public, anon, authenticated;
create trigger organization_partner_profiles_not_program before insert on public.organization_partner_profiles
  for each row execute function private.cl05_refuse_program_partner_profile();

-------------------------------------------------------------------------------
-- 6. Public reads (anon-safe)
-------------------------------------------------------------------------------
-- Active programs. Name, summary and area come from the platform-controlled
-- registry. `operated_by` is always ShelterPawtners; `steward_credit` is the
-- "Run by" credit while a stewardship is active and its membership holds.
create function public.public_community_programs(p_slug text default null)
returns table(program_id uuid, slug text, name text, summary text, city text, state_province text,
              postal_codes text[], operated_by text, steward_credit text, steward_organization_id uuid,
              steward_has_public_profile boolean, steward_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select cp.organization_id, cp.slug, cp.name, cp.summary, cp.service_city, cp.service_state,
         cp.service_postal_codes, 'ShelterPawtners'::text,
         s.public_credit,
         case when so.status = 'active' and not so.is_demo then so.id end,
         coalesce(so.status = 'active' and not so.is_demo and exists (
           select 1 from public.organization_partner_profiles pp
           where pp.organization_id = so.id and pp.publication_status = 'published'), false),
         s.starts_at
  from public.community_programs cp
  join public.organizations o on o.id = cp.organization_id
  left join lateral (
    select st.*
    from public.community_program_stewardships st
    join public.organization_memberships m
      on m.organization_id = st.program_organization_id and m.user_id = st.steward_user_id
     and m.status = 'active' and m.role in ('owner', 'administrator')
    where st.program_organization_id = cp.organization_id and st.status = 'active'
  ) s on true
  left join public.organizations so on so.id = s.steward_organization_id
  where cp.status = 'active' and o.status = 'active' and not o.is_demo
    and (p_slug is null or cp.slug = lower(btrim(p_slug)))
  order by cp.name, cp.slug
$$;
revoke all on function public.public_community_programs(text) from public;
grant execute on function public.public_community_programs(text) to anon, authenticated;

-- Marketplace: same rows (C2 definition), plus one optional filter: only
-- offers of active participants of that program. No separate marketplace.
drop function public.public_structured_offers(uuid, text, uuid);
create function public.public_structured_offers(
  p_organization_id uuid default null,
  p_market_side text default null,
  p_event_id uuid default null,
  p_community_id uuid default null
) returns table(
  offer_id uuid, offer_version_id uuid, version_number integer, organization_id uuid, business_name text,
  market_side text, title text, summary text, details text, terms text, redemption_instructions text,
  disclosure text, destination_url text, image_path text, applicability text[], starts_at timestamptz,
  ends_at timestamptz, published_at timestamptz, scope_kind text, scope_group_name text,
  scope_item_names text[], reward_form text, standard_benefit jsonb, certified_benefit jsonb,
  per_guardian_limit integer, per_pet_limit integer, availability_limit integer,
  event_id uuid, event_title text, open_ended boolean, business_logo_path text)
language sql stable security definer set search_path = '' as $$
  select p.*, private.public_business_logo_path(g.id, g.logo_path)
  from public.offers o
  join public.offer_versions v on v.id = o.current_version_id
  join public.organizations g on g.id = o.organization_id
  cross join lateral private.db1a_offer_projection(v.id) p
  where o.status = 'active'
    and v.status in ('published','scheduled')
    and v.published_at is not null
    and (v.starts_at is null or v.starts_at <= now())
    and (v.ends_at is null or v.ends_at > now())
    and g.status = 'active'
    and private.organization_market_side_is_active(o.organization_id, o.market_side)
    and not private.m1_offer_demo_state(o.id)
    and not g.is_demo
    and (p_organization_id is null or o.organization_id = p_organization_id)
    and (p_market_side is null or o.market_side = p_market_side)
    and (p_event_id is null or v.event_id = p_event_id)
    and (p_community_id is null or private.is_active_community_participant(o.organization_id, p_community_id))
  order by v.published_at desc, o.id
$$;
revoke all on function public.public_structured_offers(uuid, text, uuid, uuid) from public;
grant execute on function public.public_structured_offers(uuid, text, uuid, uuid) to anon, authenticated;

-- Businesses supporting a program: active participation, active real
-- organizations only. `has_public_profile` says whether a business page link
-- exists (/partners/:organization_id).
create function public.public_community_participants(p_program_id uuid, p_market_side text default null)
returns table(organization_id uuid, business_name text, organization_type text, city text, state_province text,
              logo_path text, has_public_profile boolean, has_live_offers boolean, participating_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, g.public_name, g.organization_type_code, l.city, l.state_province,
         private.public_business_logo_path(g.id, g.logo_path),
         exists (select 1 from public.organization_partner_profiles pp
                 where pp.organization_id = g.id and pp.publication_status = 'published'),
         exists (select 1 from public.public_structured_offers(g.id, p_market_side)),
         r.starts_at
  from public.organization_relationships r
  join public.organizations g on g.id = r.source_organization_id
  left join public.organization_locations l on l.organization_id = g.id and l.is_primary
  where r.target_organization_id = p_program_id
    and r.relationship_type_code = 'community_participant'
    and r.status = 'active'
    and (private.cl05_active_program(p_program_id)).id is not null
    and g.status = 'active'
    and not g.is_demo
    and g.organization_type_code is distinct from 'community_program'
    and (p_market_side is null or private.organization_market_side_is_active(g.id, p_market_side))
  order by g.public_name, g.id
  limit 200
$$;
revoke all on function public.public_community_participants(uuid, text) from public;
grant execute on function public.public_community_participants(uuid, text) to anon, authenticated;

-------------------------------------------------------------------------------
-- 7. Platform administrators: provision a program, grant and end stewardship
-------------------------------------------------------------------------------
-- Creates the program organization once from its registry row, with the
-- calling administrator as owner (ShelterPawtners' standing membership).
-- Idempotent: returns the existing organization.
create function public.provision_community_program(p_slug text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_program public.community_programs;
  v_org uuid;
begin
  select * into v_program from public.community_programs where slug = lower(btrim(p_slug)) for update;
  if not found then
    raise exception 'Unknown community program' using errcode = '22023';
  end if;
  if v_program.status = 'retired' then
    raise exception 'This program is retired' using errcode = '23514';
  end if;
  if v_program.organization_id is not null then
    return v_program.organization_id;
  end if;

  insert into public.organizations(created_by, organization_type, organization_type_code, public_name, status)
  values (v_uid, 'community_program', 'community_program', v_program.name, 'active')
  returning id into v_org;
  insert into public.organization_memberships(organization_id, user_id, role, status)
  values (v_org, v_uid, 'owner', 'active');
  update public.community_programs set organization_id = v_org, status = 'active' where id = v_program.id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'community_program.provision', 'organization', v_org, 'success',
          jsonb_build_object('slug', v_program.slug));
  return v_org;
end $$;
revoke all on function public.provision_community_program(text) from public, anon;
grant execute on function public.provision_community_program(text) to authenticated;

-- A steward "adopts" the program: an administrator membership plus a public
-- credit. One active steward per program; end the current one first.
create function public.grant_community_program_stewardship(
  p_program_id uuid,
  p_steward_user_id uuid,
  p_public_credit text,
  p_steward_organization_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_id uuid;
begin
  if (private.cl05_active_program(p_program_id)).id is null then
    raise exception 'Program not found or not active' using errcode = '22023', hint = 'program_unavailable';
  end if;
  if not exists (select 1 from public.profiles where id = p_steward_user_id) then
    raise exception 'Steward account not found' using errcode = '22023';
  end if;
  if p_public_credit is null or char_length(btrim(p_public_credit)) not between 1 and 120 then
    raise exception 'Give the public "Run by" credit (1 to 120 characters)' using errcode = '22023';
  end if;
  if p_steward_organization_id is not null then
    if not exists (
      select 1 from public.organizations so
      join public.organization_memberships m on m.organization_id = so.id
      where so.id = p_steward_organization_id and so.status = 'active' and not so.is_demo
        and so.organization_type_code is distinct from 'community_program'
        and m.user_id = p_steward_user_id and m.status = 'active' and m.role in ('owner', 'administrator')
    ) then
      raise exception 'The steward must be an owner or administrator of that active business'
        using errcode = '22023', hint = 'steward_organization';
    end if;
  end if;
  if exists (select 1 from public.community_program_stewardships
             where program_organization_id = p_program_id and status = 'active') then
    raise exception 'End the current stewardship first' using errcode = '23505', hint = 'stewardship_active';
  end if;

  insert into public.organization_memberships(organization_id, user_id, role, status)
  values (p_program_id, p_steward_user_id, 'administrator', 'active')
  on conflict (organization_id, user_id) do update
    set status = 'active',
        role = case when public.organization_memberships.role = 'owner' then 'owner' else 'administrator' end;

  insert into public.community_program_stewardships(program_organization_id, steward_user_id, steward_organization_id,
                                                    public_credit, starts_at, granted_by)
  values (p_program_id, p_steward_user_id, p_steward_organization_id, btrim(p_public_credit), clock_timestamp(), v_uid)
  returning id into v_id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'community_program.steward_grant', 'organization', p_program_id, 'success',
          jsonb_build_object('stewardship_id', v_id, 'steward_user_id', p_steward_user_id,
                             'steward_organization_id', p_steward_organization_id));
  return v_id;
end $$;
revoke all on function public.grant_community_program_stewardship(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.grant_community_program_stewardship(uuid, uuid, text, uuid) to authenticated;

-- Either side ends it: the steward, or a platform administrator. The
-- steward's administrator membership is revoked; ShelterPawtners' owner
-- membership and platform access are untouched.
create function public.end_community_program_stewardship(p_stewardship_id uuid, p_reason text default null)
returns table(stewardship_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.community_program_stewardships;
begin
  select * into v_row from public.community_program_stewardships where id = p_stewardship_id for update;
  if v_uid is null or not found
     or not (private.is_platform_admin() or v_row.steward_user_id = v_uid) then
    raise exception 'Stewardship not found or not authorized' using errcode = '42501';
  end if;
  if p_reason is not null and char_length(p_reason) > 500 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;
  if v_row.status = 'ended' then
    return query select v_row.id, false;
    return;
  end if;

  update public.community_program_stewardships
  set status = 'ended', ended_at = greatest(clock_timestamp(), v_row.starts_at + interval '1 microsecond'),
      ended_by = v_uid, end_reason = nullif(btrim(p_reason), '')
  where id = v_row.id;
  update public.organization_memberships
  set status = 'revoked'
  where organization_id = v_row.program_organization_id and user_id = v_row.steward_user_id and role = 'administrator';

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'community_program.steward_end', 'organization', v_row.program_organization_id, 'success',
          jsonb_build_object('stewardship_id', v_row.id,
                             'ended_by_side', case when v_row.steward_user_id = v_uid then 'steward' else 'platform' end));
  return query select v_row.id, true;
end $$;
revoke all on function public.end_community_program_stewardship(uuid, text) from public, anon;
grant execute on function public.end_community_program_stewardship(uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- 8. Participation: request, invite, decide
-------------------------------------------------------------------------------
create function private.cl05_open_participation(
  p_program_id uuid, p_organization_id uuid, p_side text, p_message text
) returns table(relationship_id uuid, status text, changed boolean)
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_existing public.organization_relationships;
  v_id uuid;
begin
  if p_message is not null and char_length(p_message) > 1000 then
    raise exception 'Message is too long' using errcode = '22023';
  end if;
  if (private.cl05_active_program(p_program_id)).id is null then
    raise exception 'Program not found or not active' using errcode = '22023', hint = 'program_unavailable';
  end if;
  perform private.cl05_require_participant_org(p_organization_id);

  select * into v_existing from public.organization_relationships r
  where r.source_organization_id = p_organization_id and r.target_organization_id = p_program_id
    and r.relationship_type_code = 'community_participant' and r.status in ('pending', 'active')
  for update;
  if found then
    return query select v_existing.id, v_existing.status, false;
    return;
  end if;

  insert into public.organization_relationships(source_organization_id, target_organization_id, relationship_type_code,
                                                status, initiated_by_side, notes, created_by)
  values (p_organization_id, p_program_id, 'community_participant', 'pending', p_side,
          nullif(btrim(p_message), ''), v_uid)
  returning id into v_id;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, case p_side when 'source' then 'community_participation.request' else 'community_participation.invite' end,
          'organization_relationship', v_id, 'success',
          jsonb_build_object('program_id', p_program_id, 'organization_id', p_organization_id));
  return query select v_id, 'pending'::text, true;
end $$;
revoke all on function private.cl05_open_participation(uuid, uuid, text, text) from public, anon, authenticated;

-- A business asks to join; the program decides. Idempotent while pending or active.
create function public.request_community_participation(p_program_id uuid, p_organization_id uuid, p_message text default null)
returns table(relationship_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.can_manage_org(p_organization_id) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  return query select * from private.cl05_open_participation(p_program_id, p_organization_id, 'source', p_message);
end $$;
revoke all on function public.request_community_participation(uuid, uuid, text) from public, anon;
grant execute on function public.request_community_participation(uuid, uuid, text) to authenticated;

-- A program invites a business; the business decides.
create function public.invite_community_participant(p_program_id uuid, p_organization_id uuid, p_message text default null)
returns table(relationship_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.is_community_program(p_program_id)
     or not private.can_manage_org(p_program_id) then
    raise exception 'Program not found or not authorized' using errcode = '42501';
  end if;
  return query select * from private.cl05_open_participation(p_program_id, p_organization_id, 'target', p_message);
end $$;
revoke all on function public.invite_community_participant(uuid, uuid, text) from public, anon;
grant execute on function public.invite_community_participant(uuid, uuid, text) to authenticated;

-- accept / decline: the side that did not start it. end: either side, from
-- pending or active; ended participation leaves every public read at once.
create function public.decide_community_participation(p_relationship_id uuid, p_decision text, p_reason text default null)
returns table(relationship_id uuid, status text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_row public.organization_relationships;
  v_source boolean;
  v_target boolean;
  v_status text;
begin
  if p_decision is null or p_decision not in ('accept', 'decline', 'end') then
    raise exception 'Decision must be accept, decline or end' using errcode = '22023';
  end if;
  if p_reason is not null and char_length(p_reason) > 500 then
    raise exception 'Reason is too long' using errcode = '22023';
  end if;
  select * into v_row from public.organization_relationships r
  where r.id = p_relationship_id and r.relationship_type_code = 'community_participant'
  for update;
  v_source := found and private.can_manage_org(v_row.source_organization_id);
  v_target := found and private.can_manage_org(v_row.target_organization_id);
  if v_uid is null or not (v_source or v_target) then
    raise exception 'Participation not found or not authorized' using errcode = '42501';
  end if;

  if p_decision in ('accept', 'decline') then
    if v_row.status <> 'pending' then
      if (p_decision = 'accept' and v_row.status = 'active') or (p_decision = 'decline' and v_row.status = 'declined') then
        return query select v_row.id, v_row.status, false;
        return;
      end if;
      raise exception 'This participation is no longer pending' using errcode = '23514', hint = 'not_pending';
    end if;
    if (v_row.initiated_by_side = 'source' and not v_target) or (v_row.initiated_by_side = 'target' and not v_source) then
      raise exception 'Waiting for the other side to decide' using errcode = '42501', hint = 'other_side_decides';
    end if;
    if p_decision = 'accept' then
      if (private.cl05_active_program(v_row.target_organization_id)).id is null then
        raise exception 'Program not found or not active' using errcode = '22023', hint = 'program_unavailable';
      end if;
      perform private.cl05_require_participant_org(v_row.source_organization_id);
      v_status := 'active';
      update public.organization_relationships set status = 'active', starts_at = clock_timestamp() where id = v_row.id;
    else
      v_status := 'declined';
      update public.organization_relationships set status = 'declined' where id = v_row.id;
    end if;
  else
    if v_row.status in ('inactive', 'declined') then
      return query select v_row.id, v_row.status, false;
      return;
    end if;
    v_status := 'inactive';
    update public.organization_relationships
    set status = 'inactive', ends_at = greatest(clock_timestamp(), v_row.starts_at + interval '1 microsecond')
    where id = v_row.id;
  end if;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'community_participation.' || p_decision, 'organization_relationship', v_row.id, 'success',
          jsonb_build_object('program_id', v_row.target_organization_id, 'organization_id', v_row.source_organization_id,
                             'reason', nullif(btrim(p_reason), '')));
  return query select v_row.id, v_status, true;
end $$;
revoke all on function public.decide_community_participation(uuid, text, text) from public, anon;
grant execute on function public.decide_community_participation(uuid, text, text) to authenticated;

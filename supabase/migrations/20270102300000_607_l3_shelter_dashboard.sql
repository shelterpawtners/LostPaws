-- #607 packet L3: the shelter dashboard and its reports. Read-only: no new
-- tables. Each count and its list come from one definition
-- (private.l3_dashboard_items for to-do and stages, private.l3_report_events
-- for reports), so they cannot disagree. Nothing here returns an adopter.

-- One row for every (bucket, pet). The stage rule is list_shelter_pets'.
create function private.l3_dashboard_items(p_org uuid)
returns table(bucket text, shelter_pet_id uuid, pet_name text, species text, source_animal_id text,
              due_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.id, s.pet_name, s.species, s.source_animal_id, s.created_at, s.custody_status,
           s.custody_status = 'in_care' as here,
           s.report_card <> '{}'::jsonb as has_report,
           coalesce(c.facts_revision = s.facts_revision, false) as certified,
           s.adoptable_at, a.status as activation_status, a.paperwork_path, a.expires_at,
           private.s1_invite_status(a.status, a.expires_at, i.status) as invite
    from private.shelter_pets s
    left join lateral (select x.* from private.adoption_activations x
                       where x.shelter_pet_id = s.id order by x.created_at desc, x.id limit 1) a on true
    left join private.adoption_activation_deliveries i on i.activation_id = a.id and i.delivery_kind = 'invitation'
    left join lateral (select x.facts_revision from private.shelter_pet_certifications x
                       where x.shelter_pet_id = s.id order by x.certified_at desc, x.id limit 1) c on true
    where s.shelter_organization_id = p_org
  ), staged as (
    select b.*,
      b.here and coalesce(b.invite in ('not_sent', 'code_issued', 'sending', 'sent', 'email_failed', 'needs_review'), false)
        as waiting
    from base b
  )
  select k.bucket, t.id, t.pet_name, t.species, t.source_animal_id,
         case when k.bucket = 'invite_expiring' then t.expires_at end, t.created_at
  from staged t
  cross join lateral (values
    ('finish_entry', t.here and not t.waiting and not t.has_report),
    ('certify', t.here and not t.waiting and t.has_report and not t.certified),
    ('paperwork_missing', t.here and coalesce(t.activation_status in ('staged', 'invited', 'conflict'), false)
                          and t.paperwork_path is null),
    ('handoff_waiting', t.waiting),
    ('invite_expiring', t.here and coalesce(t.invite in ('code_issued', 'sending', 'sent', 'email_failed'), false)
                        and coalesce(t.expires_at > now() and t.expires_at <= now() + interval '7 days', false)),
    ('in_care', t.here),
    ('certified', t.here and t.certified),
    ('adoptable', t.here and not t.waiting and t.adoptable_at is not null),
    ('handoff_pending', t.waiting),
    ('adopted', t.custody_status = 'adopted')
  ) as k(bucket, matches)
  where k.matches
$$;

create function private.l3_buckets() returns text[]
language sql immutable set search_path = '' as $$
  select array['finish_entry', 'certify', 'paperwork_missing', 'handoff_waiting', 'invite_expiring',
               'in_care', 'certified', 'adoptable', 'handoff_pending', 'adopted']
$$;

-- What happened in a range of Michigan calendar days, both ends included.
create function private.l3_report_events(p_org uuid, p_from date, p_to date)
returns table(metric text, shelter_pet_id uuid, pet_name text, species text, source_animal_id text,
              occurred_at timestamptz, days_to_adoption numeric, offer_title text)
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select p_from::timestamp at time zone 'America/Detroit' as lo,
           (p_to + 1)::timestamp at time zone 'America/Detroit' as hi
  )
  select 'pet_entered', s.id, s.pet_name, s.species, s.source_animal_id, s.created_at, null::numeric, null::text
  from private.shelter_pets s, bounds b
  where s.shelter_organization_id = p_org and s.created_at >= b.lo and s.created_at < b.hi
  union all
  select 'adoption', s.id, s.pet_name, s.species, s.source_animal_id, s.custody_ended_at,
         round((extract(epoch from s.custody_ended_at - s.custody_started_at) / 86400)::numeric, 1), null
  from private.shelter_pets s, bounds b
  where s.shelter_organization_id = p_org and s.custody_status = 'adopted'
    and s.custody_ended_at >= b.lo and s.custody_ended_at < b.hi
  union all
  select 'offer_used', s.id, s.pet_name, s.species, s.source_animal_id, r.confirmed_at, null, v.title
  from private.shelter_offer_claims sc
  join private.shelter_pets s on s.id = sc.shelter_pet_id
  join public.offer_claims c on c.id = sc.claim_id
  join public.offer_versions v on v.id = c.offer_version_id
  join public.redemptions r on r.claim_id = c.id and r.status = 'confirmed'
  cross join bounds b
  where s.shelter_organization_id = p_org and r.confirmed_at >= b.lo and r.confirmed_at < b.hi
$$;

create function private.l3_assert_staff(p_org uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_org is null
     or not (coalesce(private.is_platform_admin(), false)
             or coalesce(private.cl07_is_shelter_member(p_org, auth.uid()), false)) then
    raise exception 'Active shelter or rescue membership is required' using errcode = '42501';
  end if;
end $$;

create function private.l3_assert_range(p_from date, p_to date) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
     or p_to < p_from or p_to - p_from > 3660 then
    raise exception 'Choose a start date and an end date, in that order, up to ten years apart' using errcode = '22023';
  end if;
end $$;

create function public.shelter_dashboard_counts(p_shelter_organization_id uuid)
returns table(bucket text, item_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.l3_assert_staff(p_shelter_organization_id);
  return query
    select k.name, count(i.shelter_pet_id)
    from unnest(private.l3_buckets()) with ordinality as k(name, position)
    left join private.l3_dashboard_items(p_shelter_organization_id) i on i.bucket = k.name
    group by k.name, k.position
    order by k.position;
end $$;

create function public.shelter_dashboard_items(
  p_shelter_organization_id uuid, p_bucket text, p_limit integer default 50, p_offset integer default 0)
returns table(shelter_pet_id uuid, pet_name text, species text, source_animal_id text,
              due_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.l3_assert_staff(p_shelter_organization_id);
  if p_bucket is null or not p_bucket = any(private.l3_buckets()) then
    raise exception 'Unknown list' using errcode = '22023';
  end if;
  return query
    select i.shelter_pet_id, i.pet_name, i.species, i.source_animal_id, i.due_at, count(*) over ()
    from private.l3_dashboard_items(p_shelter_organization_id) i
    where i.bucket = p_bucket
    order by i.due_at nulls last, i.created_at desc, i.shelter_pet_id
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.shelter_dashboard_report(p_shelter_organization_id uuid, p_from date, p_to date)
returns table(pets_entered bigint, adoptions_completed bigint, average_days_to_adoption numeric, offers_used bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.l3_assert_staff(p_shelter_organization_id);
  perform private.l3_assert_range(p_from, p_to);
  return query
    select count(*) filter (where e.metric = 'pet_entered'),
           count(*) filter (where e.metric = 'adoption'),
           round(avg(e.days_to_adoption) filter (where e.metric = 'adoption'), 1),
           count(*) filter (where e.metric = 'offer_used')
    from private.l3_report_events(p_shelter_organization_id, p_from, p_to) e;
end $$;

create function public.shelter_dashboard_report_rows(
  p_shelter_organization_id uuid, p_from date, p_to date, p_metric text default null,
  p_limit integer default 200, p_offset integer default 0)
returns table(metric text, shelter_pet_id uuid, pet_name text, species text, source_animal_id text,
              occurred_at timestamptz, days_to_adoption numeric, offer_title text, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.l3_assert_staff(p_shelter_organization_id);
  perform private.l3_assert_range(p_from, p_to);
  if p_metric is not null and p_metric not in ('pet_entered', 'adoption', 'offer_used') then
    raise exception 'Unknown report' using errcode = '22023';
  end if;
  return query
    select e.metric, e.shelter_pet_id, e.pet_name, e.species, e.source_animal_id, e.occurred_at,
           e.days_to_adoption, e.offer_title, count(*) over ()
    from private.l3_report_events(p_shelter_organization_id, p_from, p_to) e
    where p_metric is null or e.metric = p_metric
    order by e.occurred_at, e.metric, e.shelter_pet_id, e.offer_title
    limit least(greatest(coalesce(p_limit, 200), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
end $$;

revoke all on function private.l3_dashboard_items(uuid), private.l3_buckets(),
  private.l3_report_events(uuid, date, date), private.l3_assert_staff(uuid), private.l3_assert_range(date, date)
  from public, anon, authenticated;
revoke all on function public.shelter_dashboard_counts(uuid),
  public.shelter_dashboard_items(uuid, text, integer, integer),
  public.shelter_dashboard_report(uuid, date, date),
  public.shelter_dashboard_report_rows(uuid, date, date, text, integer, integer) from public, anon;
grant execute on function public.shelter_dashboard_counts(uuid),
  public.shelter_dashboard_items(uuid, text, integer, integer),
  public.shelter_dashboard_report(uuid, date, date),
  public.shelter_dashboard_report_rows(uuid, date, date, text, integer, integer) to authenticated;
comment on function public.shelter_dashboard_counts(uuid) is
  '#607 L3: to-do and stage counts for one shelter, for its active staff and platform administrators.';
comment on function public.shelter_dashboard_report_rows(uuid, date, date, text, integer, integer) is
  '#607 L3: the rows behind one shelter''s report. Never returns an adopter.';

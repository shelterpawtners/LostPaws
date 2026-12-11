-- PD-1 (#513): reviewed batch import of public shelter and rescue listings, and
-- public-source events. Founder decision 2026-12-10 ("reviewed batch import"),
-- superseding P-CL04-3 (manual curation only). Contract:
-- docs/data/ORGANIZATION-DIRECTORY-CL-04.md ("PD-1") and
-- docs/engineering/INTERFACES.md ("PD-1").
--
--   * Research lands in repo CSVs (data/public-directory/**); the founder
--     approves each batch as a PR; a platform administrator then loads the
--     approved rows here. One import_jobs row per load records totals, rejects
--     and every row's outcome.
--   * Rows are keyed on (source system `public_research`, listing_key /
--     event_key), so a re-run updates in place and never duplicates.
--   * A claimed, claim-pending, merged or administrator-suppressed listing is
--     never overwritten by an import.
--   * New rows load hidden unless p_publish is true; publish_directory_import
--     shows a loaded job's hidden rows (showing real names stays owner-gated
--     per batch, separately from loading).
--   * Public-source events belong to a directory listing, not a member
--     organization, and carry their source URL and observation date. Member
--     events and their policies are unchanged.
-- No data is loaded by this migration.

-------------------------------------------------------------------------------
-- 1. Reference data
-------------------------------------------------------------------------------
insert into public.source_systems(code, name, source_type) values
  ('public_research', 'Public sources (reviewed research batch)', 'csv')
on conflict (code) do update set name = excluded.name, source_type = excluded.source_type;

insert into public.provenance_types(code, label, trust_rank) values
  ('public_source', 'Listed from public sources', 35)
on conflict (code) do update set label = excluded.label, trust_rank = excluded.trust_rank;

-------------------------------------------------------------------------------
-- 2. Platform-level import jobs
-------------------------------------------------------------------------------
-- An organization's own imports keep organization_id; a platform directory or
-- public-event load has none. Clients still cannot write jobs without an
-- organization (imports_org_manage needs can_manage_org).
alter table public.import_jobs
  alter column organization_id drop not null,
  add column records_unchanged integer not null default 0 check (records_unchanged >= 0),
  add column records_skipped integer not null default 0 check (records_skipped >= 0),
  add column result_detail jsonb,
  add constraint import_jobs_platform_scope check (
    organization_id is not null or import_type in ('directory_listings', 'public_source_events'));

create policy imports_platform_admin_read on public.import_jobs
  for select to authenticated using (organization_id is null and private.is_platform_admin());

-------------------------------------------------------------------------------
-- 3. Listings: the public source URL
-------------------------------------------------------------------------------
-- source_reference is the stable import key (listing_key); source_url is the
-- public page the facts were read from, shown on the listing page.
alter table public.organization_directory_listings
  add column source_url text check (source_url is null or (source_url ~* '^https?://' and char_length(source_url) <= 2000));

-- CB15 read, same signature and visibility: the public source is the
-- source_url, or (hand-curated rows) a source_reference that is a URL.
create or replace function public.public_directory_listing(p_listing_id uuid)
returns table(listing_id uuid, display_name text, category text, city text, state_province text, postal_code text,
              website_url text, public_phone text, listing_status text, organization_id uuid, is_participating boolean,
              street_address_1 text, organization_type_code text, source_system text, source_reference text,
              source_observed_at timestamptz, public_email text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.display_name, c.label, l.city, l.state_province, l.postal_code, l.website_url, l.public_phone,
         l.listing_status,
         case when l.listing_status = 'claimed' then l.organization_id end,
         coalesce(l.listing_status = 'claimed' and o.status = 'active', false),
         l.street_address_1, l.organization_type_code, s.code,
         coalesce(l.source_url, case when l.source_reference ~* '^https?://' then l.source_reference end),
         l.source_observed_at, l.public_email
  from public.organization_directory_listings l
  join public.source_systems s on s.id = l.source_system_id
  left join public.partner_categories c on c.code = l.category_code
  left join public.organizations o on o.id = l.organization_id
  where l.id = p_listing_id
    and l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
    and l.is_demo = false
$$;

-- Same visibility rule as the listing reads, as a boolean, for the events
-- policy (anon has no access to the private schema or the listings table).
create function public.directory_listing_is_public(p_listing_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_directory_listings l
    where l.id = p_listing_id
      and l.listing_status in ('unclaimed', 'claim_pending', 'claimed')
      and l.is_demo = false)
$$;
revoke all on function public.directory_listing_is_public(uuid) from public;
grant execute on function public.directory_listing_is_public(uuid) to anon, authenticated;

-------------------------------------------------------------------------------
-- 4. Public-source events
-------------------------------------------------------------------------------
alter table public.events
  add column source_kind text not null default 'member' check (source_kind in ('member', 'public_source')),
  add column directory_listing_id uuid references public.organization_directory_listings(id),
  add column source_url text check (source_url is null or (source_url ~* '^https?://' and char_length(source_url) <= 2000)),
  add column event_url text check (event_url is null or (event_url ~* '^https?://' and char_length(event_url) <= 2000)),
  add column source_observed_at timestamptz,
  add column source_system_id uuid references public.source_systems(id),
  add column source_reference text,
  add column import_job_id uuid references public.import_jobs(id),
  add constraint events_source_shape check (
    (source_kind = 'member' and directory_listing_id is null and source_url is null and source_observed_at is null
     and source_system_id is null and source_reference is null and import_job_id is null)
    or (source_kind = 'public_source' and organization_id is null and directory_listing_id is not null
        and source_url is not null and source_observed_at is not null and source_system_id is not null
        and source_reference is not null));
create unique index events_source_unique on public.events(source_system_id, source_reference)
  where source_reference is not null;
create index events_directory_listing_idx on public.events(directory_listing_id) where directory_listing_id is not null;
create index events_import_job_idx on public.events(import_job_id) where import_job_id is not null;

-- Public reads: unchanged for member events; a public-source event shows only
-- while its listing is publicly visible. Split by role as in Track 2.
drop policy events_public_read on public.events;
create policy events_public_read on public.events for select to anon using (
  status = 'active'
  and published_at is not null
  and (ends_at is null or ends_at > now())
  and is_demo = false
  and (directory_listing_id is null or public.directory_listing_is_public(directory_listing_id))
);

drop policy events_read on public.events;
create policy events_read on public.events for select to authenticated using (
  (status = 'active' and published_at is not null and (ends_at is null or ends_at > now()) and is_demo = false
   and (directory_listing_id is null or public.directory_listing_is_public(directory_listing_id)))
  or (organization_id is not null and private.can_manage_org(organization_id, array['owner', 'administrator', 'publisher', 'member']))
  or (source_kind = 'member' and organization_id is null and created_by = (select auth.uid()))
  or (source_kind = 'public_source' and private.is_platform_admin())
);

-- Members write member events only; public-source events are written only by
-- the import and publish RPCs below.
drop policy events_insert on public.events;
create policy events_insert on public.events for insert to authenticated with check (
  created_by = (select auth.uid())
  and source_kind = 'member'
  and (organization_id is null or private.can_manage_org(organization_id, array['owner', 'administrator', 'publisher']))
);

drop policy events_update on public.events;
create policy events_update on public.events for update to authenticated using (
  source_kind = 'member'
  and ((organization_id is not null and private.can_manage_org(organization_id, array['owner', 'administrator', 'publisher']))
       or (organization_id is null and created_by = (select auth.uid())))
) with check (
  source_kind = 'member'
  and ((organization_id is not null and private.can_manage_org(organization_id, array['owner', 'administrator', 'publisher']))
       or (organization_id is null and created_by = (select auth.uid())))
);

-------------------------------------------------------------------------------
-- 5. Helpers
-------------------------------------------------------------------------------
-- The status reason that marks an imported listing as loaded but not yet shown.
create function private.pd1_unpublished_reason() returns text
language sql immutable set search_path = '' as $$ select 'Imported from public sources; awaiting publication'::text $$;
revoke all on function private.pd1_unpublished_reason() from public, anon, authenticated;

create function private.pd1_text(p_row jsonb, p_key text) returns text
language sql immutable set search_path = '' as $$ select nullif(btrim(p_row->>p_key), '') $$;
revoke all on function private.pd1_text(jsonb, text) from public, anon, authenticated;

-- Opens a running platform import job for the caller.
create function private.pd1_open_job(p_uid uuid, p_import_type text, p_batch_reference text, p_rows jsonb, p_is_demo boolean)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_batch_reference is null or char_length(btrim(p_batch_reference)) not between 1 and 300 then
    raise exception 'Name the approved batch (file and commit)' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'Rows must be a JSON array of 1 to 1000 objects' using errcode = '22023';
  end if;
  -- One import at a time, so two loads of the same key cannot race.
  perform pg_advisory_xact_lock(hashtext('pd1_public_directory_import'));
  insert into public.import_jobs(organization_id, source_system_id, source_reference, import_type, started_at, status,
                                 records_received, is_demo, created_by)
  select null, s.id, btrim(p_batch_reference), p_import_type, now(), 'running', jsonb_array_length(p_rows),
         coalesce(p_is_demo, false), p_uid
  from public.source_systems s where s.code = 'public_research'
  returning id into v_id;
  return v_id;
end $$;
revoke all on function private.pd1_open_job(uuid, text, text, jsonb, boolean) from public, anon, authenticated;

-- Closes the job from its row outcomes and returns the summary.
create function private.pd1_close_job(p_uid uuid, p_job_id uuid, p_rows jsonb)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_job public.import_jobs;
  v_rejects text;
begin
  select string_agg(reason || ' (' || n || ')', ', ' order by reason) into v_rejects
  from (select r->>'reason' reason, count(*) n from jsonb_array_elements(p_rows) r
        where r->>'outcome' = 'rejected' group by 1) x;
  update public.import_jobs set
    records_created = (select count(*) from jsonb_array_elements(p_rows) r where r->>'outcome' in ('created', 'linked')),
    records_updated = (select count(*) from jsonb_array_elements(p_rows) r where r->>'outcome' = 'updated'),
    records_unchanged = (select count(*) from jsonb_array_elements(p_rows) r where r->>'outcome' = 'unchanged'),
    records_skipped = (select count(*) from jsonb_array_elements(p_rows) r where r->>'outcome' = 'skipped'),
    records_rejected = (select count(*) from jsonb_array_elements(p_rows) r where r->>'outcome' = 'rejected'),
    status = case when v_rejects is null then 'completed' else 'completed_with_errors' end,
    completed_at = now(),
    error_summary = case when v_rejects is not null then 'Rejected: ' || v_rejects end,
    result_detail = p_rows
  where id = p_job_id
  returning * into v_job;
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_uid, 'public_directory.import', 'import_job', p_job_id, v_job.status,
          jsonb_build_object('import_type', v_job.import_type, 'batch', v_job.source_reference,
                             'received', v_job.records_received, 'created', v_job.records_created,
                             'updated', v_job.records_updated, 'unchanged', v_job.records_unchanged,
                             'skipped', v_job.records_skipped, 'rejected', v_job.records_rejected));
  return jsonb_build_object(
    'import_job_id', v_job.id, 'status', v_job.status, 'received', v_job.records_received,
    'created', v_job.records_created, 'updated', v_job.records_updated, 'unchanged', v_job.records_unchanged,
    'skipped', v_job.records_skipped, 'rejected', v_job.records_rejected, 'rows', p_rows);
end $$;
revoke all on function private.pd1_close_job(uuid, uuid, jsonb) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 6. Administrator: batch import of reviewed listings
-------------------------------------------------------------------------------
-- p_rows: JSON array of objects shaped like a row of
-- data/public-directory/michigan/organizations.csv (keys = CSV headers).
-- Used: listing_key (required, the import key), display_name,
-- organization_type_code (shelter or rescue), street_address, city,
-- state_province, postal_code, public_phone, public_email, website_url,
-- source_url (required), checked_on (required, date). Research-only columns
-- (mdard_*, county, adoption_url, species, ein, confidence,
-- outreach_priority, notes) are ignored.
-- Row outcomes: created, linked (an unkeyed hand-curated unclaimed listing with
-- the same name and postal code takes the key), updated, unchanged, skipped
-- (claimed, claim_pending, merged or suppressed by an administrator: never
-- overwritten), rejected (with a reason).
create function public.import_directory_listings(
  p_batch_reference text,
  p_rows jsonb,
  p_publish boolean default false,
  p_is_demo boolean default false
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_source uuid := (select s.id from public.source_systems s where s.code = 'public_research');
  v_hidden text := private.pd1_unpublished_reason();
  v_demo boolean := coalesce(p_is_demo, false);
  v_job uuid;
  v_row jsonb;
  v_out jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_key text;
  v_name text;
  v_type text;
  v_street text;
  v_city text;
  v_state text;
  v_postal text;
  v_phone text;
  v_email text;
  v_site text;
  v_source_url text;
  v_observed timestamptz;
  v_existing public.organization_directory_listings;
  v_id uuid;
  v_outcome text;
  v_reason text;
begin
  v_job := private.pd1_open_job(v_uid, 'directory_listings', p_batch_reference, p_rows, v_demo);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_key := null; v_id := null; v_outcome := 'rejected'; v_reason := null;
    begin
      if jsonb_typeof(v_row) is distinct from 'object' then
        v_reason := 'not_an_object';
      else
        v_key := private.pd1_text(v_row, 'listing_key');
        v_name := private.pd1_text(v_row, 'display_name');
        v_type := private.pd1_text(v_row, 'organization_type_code');
        v_street := private.pd1_text(v_row, 'street_address');
        v_city := private.pd1_text(v_row, 'city');
        v_state := private.pd1_text(v_row, 'state_province');
        v_postal := private.pd1_text(v_row, 'postal_code');
        v_phone := private.pd1_text(v_row, 'public_phone');
        v_email := lower(private.pd1_text(v_row, 'public_email'));
        v_site := private.pd1_text(v_row, 'website_url');
        v_source_url := private.pd1_text(v_row, 'source_url');
        if v_key is null or v_key !~ '^[a-z]{2}-[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_key) > 120 then
          v_reason := 'invalid_listing_key';
        elsif v_key = any(v_seen) then
          v_reason := 'duplicate_key_in_batch';
        elsif v_name is null then
          v_reason := 'missing_display_name';
        elsif v_type is null or v_type not in ('shelter', 'rescue') then
          v_reason := 'unsupported_organization_type';
        elsif v_source_url is null or v_source_url !~* '^https?://' then
          v_reason := 'missing_source_url';
        elsif private.pd1_text(v_row, 'checked_on') is null
              or private.pd1_text(v_row, 'checked_on') !~ '^\d{4}-\d{2}-\d{2}' then
          v_reason := 'invalid_checked_on';
        end if;
      end if;

      if v_reason is null then
        v_seen := v_seen || v_key;
        v_observed := (private.pd1_text(v_row, 'checked_on'))::timestamptz;

        select * into v_existing from public.organization_directory_listings l
        where l.source_system_id = v_source and l.source_reference = v_key
        for update;
        if not found then
          -- An unkeyed, hand-curated, unclaimed listing for the same place
          -- takes the key instead of being duplicated.
          select * into v_existing from public.organization_directory_listings l
          where l.normalized_name = btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', ' ', 'g'))
            and coalesce(l.postal_code, '') = coalesce(v_postal, '')
            and l.listing_status not in ('merged', 'suppressed')
          for update;
          if found and (v_existing.source_reference is not null or v_existing.listing_status <> 'unclaimed'
                        or v_existing.is_demo <> v_demo) then
            v_id := v_existing.id;
            v_reason := 'matches_existing_listing';
          elsif found then
            update public.organization_directory_listings set
              display_name = v_name, organization_type_code = v_type, street_address_1 = v_street, city = v_city,
              state_province = v_state, postal_code = v_postal, public_phone = v_phone, public_email = v_email,
              website_url = v_site, source_url = v_source_url, source_observed_at = v_observed,
              source_system_id = v_source, source_reference = v_key, import_job_id = v_job,
              provenance_code = 'public_source'
            where id = v_existing.id;
            v_id := v_existing.id;
            v_outcome := 'linked';
          else
            insert into public.organization_directory_listings(
              listing_status, status_reason, display_name, organization_type_code, street_address_1, city,
              state_province, postal_code, public_phone, public_email, website_url, source_url, source_observed_at,
              source_system_id, source_reference, import_job_id, provenance_code, is_demo, created_by)
            values (
              case when p_publish then 'unclaimed' else 'suppressed' end,
              case when p_publish then null else v_hidden end,
              v_name, v_type, v_street, v_city, v_state, v_postal, v_phone, v_email, v_site, v_source_url, v_observed,
              v_source, v_key, v_job, 'public_source', v_demo, v_uid)
            returning id into v_id;
            v_outcome := 'created';
          end if;
        elsif v_existing.is_demo <> v_demo then
          v_id := v_existing.id;
          v_reason := 'demo_mismatch';
        elsif v_existing.listing_status in ('claimed', 'claim_pending', 'merged')
              or (v_existing.listing_status = 'suppressed' and v_existing.status_reason is distinct from v_hidden) then
          v_id := v_existing.id;
          v_outcome := 'skipped';
          v_reason := v_existing.listing_status;
        elsif (v_existing.display_name, v_existing.organization_type_code, v_existing.street_address_1, v_existing.city,
               v_existing.state_province, v_existing.postal_code, v_existing.public_phone, v_existing.public_email,
               v_existing.website_url, v_existing.source_url, v_existing.source_observed_at)
              is not distinct from
              (v_name, v_type, v_street, v_city, v_state, v_postal, v_phone, v_email, v_site, v_source_url, v_observed) then
          v_id := v_existing.id;
          v_outcome := 'unchanged';
        else
          update public.organization_directory_listings set
            display_name = v_name, organization_type_code = v_type, street_address_1 = v_street, city = v_city,
            state_province = v_state, postal_code = v_postal, public_phone = v_phone, public_email = v_email,
            website_url = v_site, source_url = v_source_url, source_observed_at = v_observed, import_job_id = v_job
          where id = v_existing.id;
          v_id := v_existing.id;
          v_outcome := 'updated';
        end if;
      end if;
    exception when data_exception or integrity_constraint_violation then
      v_outcome := 'rejected';
      v_reason := 'invalid_value: ' || left(sqlerrm, 200);
    end;
    if v_outcome = 'rejected' and v_reason is null then
      v_reason := 'invalid_row';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'key', v_key, 'outcome', v_outcome, 'listing_id', v_id, 'reason', v_reason)));
  end loop;

  return private.pd1_close_job(v_uid, v_job, v_out);
end $$;
revoke all on function public.import_directory_listings(text, jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_directory_listings(text, jsonb, boolean, boolean) to authenticated;

-------------------------------------------------------------------------------
-- 7. Administrator: batch import of public-source events
-------------------------------------------------------------------------------
-- p_rows: objects shaped like data/public-directory/michigan/events.csv.
-- Used: event_key (required), title, organizer_listing_key (required: the
-- organizer must already be listed by an import), event_type (adoption_event,
-- fundraiser, clinic), starts_at (required), ends_at, venue, city, is_online,
-- event_url, source_url (required), checked_on (required), status (scheduled,
-- cancelled, past; default scheduled), summary (optional; a plain one is
-- written otherwise). organizer_name, county and notes are ignored.
-- New events load as drafts unless p_publish is true. A cancelled event is
-- suspended; a new event that is past or cancelled is skipped. An event an
-- administrator suspended stays suspended.
create function public.import_public_source_events(
  p_batch_reference text,
  p_rows jsonb,
  p_publish boolean default false,
  p_is_demo boolean default false
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_source uuid := (select s.id from public.source_systems s where s.code = 'public_research');
  v_demo boolean := coalesce(p_is_demo, false);
  v_job uuid;
  v_row jsonb;
  v_out jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_key text;
  v_title text;
  v_category text;
  v_starts timestamptz;
  v_ends timestamptz;
  v_venue text;
  v_city text;
  v_online boolean;
  v_event_url text;
  v_source_url text;
  v_observed timestamptz;
  v_row_status text;
  v_summary text;
  v_listing public.organization_directory_listings;
  v_existing public.events;
  v_next_status public.record_status;
  v_id uuid;
  v_outcome text;
  v_reason text;
begin
  v_job := private.pd1_open_job(v_uid, 'public_source_events', p_batch_reference, p_rows, v_demo);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_key := null; v_id := null; v_outcome := 'rejected'; v_reason := null;
    begin
      if jsonb_typeof(v_row) is distinct from 'object' then
        v_reason := 'not_an_object';
      else
        v_key := private.pd1_text(v_row, 'event_key');
        v_title := private.pd1_text(v_row, 'title');
        v_category := case private.pd1_text(v_row, 'event_type')
          when 'adoption_event' then 'Adoption Event'
          when 'fundraiser' then 'Rescue Fundraiser'
          when 'clinic' then 'Vaccine/Wellness Clinic' end;
        v_venue := private.pd1_text(v_row, 'venue');
        v_city := private.pd1_text(v_row, 'city');
        v_event_url := private.pd1_text(v_row, 'event_url');
        v_source_url := private.pd1_text(v_row, 'source_url');
        v_row_status := coalesce(lower(private.pd1_text(v_row, 'status')), 'scheduled');
        select * into v_listing from public.organization_directory_listings l
        where l.source_system_id = v_source and l.source_reference = private.pd1_text(v_row, 'organizer_listing_key');
        if v_key is null or v_key !~ '^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_key) > 160 then
          v_reason := 'invalid_event_key';
        elsif v_key = any(v_seen) then
          v_reason := 'duplicate_key_in_batch';
        elsif v_title is null or char_length(v_title) > 180 then
          v_reason := 'invalid_title';
        elsif v_category is null then
          v_reason := 'unsupported_event_type';
        elsif v_listing.id is null then
          v_reason := 'organizer_not_listed';
        elsif v_listing.is_demo <> v_demo then
          v_reason := 'demo_mismatch';
        elsif v_listing.listing_status = 'merged' then
          v_reason := 'organizer_merged';
        elsif v_source_url is null or v_source_url !~* '^https?://' then
          v_reason := 'missing_source_url';
        elsif private.pd1_text(v_row, 'checked_on') is null
              or private.pd1_text(v_row, 'checked_on') !~ '^\d{4}-\d{2}-\d{2}' then
          v_reason := 'invalid_checked_on';
        elsif private.pd1_text(v_row, 'starts_at') is null then
          v_reason := 'missing_starts_at';
        elsif v_row_status not in ('scheduled', 'cancelled', 'past') then
          v_reason := 'unsupported_status';
        end if;
      end if;

      if v_reason is null then
        v_seen := v_seen || v_key;
        v_starts := (private.pd1_text(v_row, 'starts_at'))::timestamptz;
        v_ends := (private.pd1_text(v_row, 'ends_at'))::timestamptz;
        v_observed := (private.pd1_text(v_row, 'checked_on'))::timestamptz;
        v_online := coalesce(lower(private.pd1_text(v_row, 'is_online')) in ('true', 'yes', '1'), false);
        v_summary := coalesce(private.pd1_text(v_row, 'summary'),
          v_category || ' listed by ' || v_listing.display_name
          || case when v_online then ', online' when v_city is not null then ' in ' || v_city else '' end || '.');

        select * into v_existing from public.events e
        where e.source_system_id = v_source and e.source_reference = v_key
        for update;
        if not found then
          if v_row_status in ('cancelled', 'past') or coalesce(v_ends, v_starts) <= now() then
            v_outcome := 'skipped';
            v_reason := case when v_row_status = 'cancelled' then 'cancelled' else 'past_event' end;
          else
            insert into public.events(
              created_by, audience, category, title, summary, details, service_area, is_online, starts_at, ends_at,
              status, published_at, is_demo, source_kind, directory_listing_id, source_url, event_url,
              source_observed_at, source_system_id, source_reference, import_job_id)
            values (
              v_uid, 'both', v_category, v_title, v_summary, v_venue, v_city, v_online, v_starts, v_ends,
              case when p_publish then 'active' else 'draft' end::public.record_status,
              case when p_publish then now() end, v_demo, 'public_source', v_listing.id, v_source_url, v_event_url,
              v_observed, v_source, v_key, v_job)
            returning id into v_id;
            v_outcome := 'created';
          end if;
        elsif v_existing.is_demo <> v_demo then
          v_id := v_existing.id;
          v_reason := 'demo_mismatch';
        else
          v_next_status := case when v_row_status = 'cancelled' then 'suspended'::public.record_status
                                else v_existing.status end;
          if (v_existing.title, v_existing.category, v_existing.summary, v_existing.details, v_existing.service_area,
              v_existing.is_online, v_existing.starts_at, v_existing.ends_at, v_existing.directory_listing_id,
              v_existing.source_url, v_existing.event_url, v_existing.source_observed_at, v_existing.status)
             is not distinct from
             (v_title, v_category, v_summary, v_venue, v_city, v_online, v_starts, v_ends, v_listing.id,
              v_source_url, v_event_url, v_observed, v_next_status) then
            v_id := v_existing.id;
            v_outcome := 'unchanged';
          else
            update public.events set
              title = v_title, category = v_category, summary = v_summary, details = v_venue, service_area = v_city,
              is_online = v_online, starts_at = v_starts, ends_at = v_ends, directory_listing_id = v_listing.id,
              source_url = v_source_url, event_url = v_event_url, source_observed_at = v_observed,
              status = v_next_status, import_job_id = v_job
            where id = v_existing.id;
            v_id := v_existing.id;
            v_outcome := 'updated';
          end if;
        end if;
      end if;
    exception when data_exception or integrity_constraint_violation then
      v_outcome := 'rejected';
      v_reason := 'invalid_value: ' || left(sqlerrm, 200);
    end;
    if v_outcome = 'rejected' and v_reason is null then
      v_reason := 'invalid_row';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'key', v_key, 'outcome', v_outcome, 'event_id', v_id, 'reason', v_reason)));
  end loop;

  return private.pd1_close_job(v_uid, v_job, v_out);
end $$;
revoke all on function public.import_public_source_events(text, jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_public_source_events(text, jsonb, boolean, boolean) to authenticated;

-------------------------------------------------------------------------------
-- 8. Administrator: publish a loaded job
-------------------------------------------------------------------------------
-- Shows the rows a job loaded hidden: listings become unclaimed, draft events
-- become active and published. Rows a later job touched belong to that job.
-- A listing that now collides with a visible one (same name and postal code)
-- stays hidden and is reported. Repeating the call changes nothing.
create function public.publish_directory_import(p_import_job_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_job public.import_jobs;
  v_hidden text := private.pd1_unpublished_reason();
  v_listing uuid;
  v_published integer := 0;
  v_failed jsonb := '[]'::jsonb;
begin
  select * into v_job from public.import_jobs j
  where j.id = p_import_job_id and j.organization_id is null
    and j.import_type in ('directory_listings', 'public_source_events')
  for update;
  if not found then
    raise exception 'Import job not found' using errcode = 'P0002';
  end if;

  if v_job.import_type = 'directory_listings' then
    for v_listing in
      select l.id from public.organization_directory_listings l
      where l.import_job_id = v_job.id and l.listing_status = 'suppressed' and l.status_reason = v_hidden
      order by l.display_name, l.id
    loop
      begin
        update public.organization_directory_listings
        set listing_status = 'unclaimed', status_reason = null
        where id = v_listing;
        v_published := v_published + 1;
      exception when unique_violation then
        v_failed := v_failed || jsonb_build_array(jsonb_build_object('listing_id', v_listing,
                                                                     'reason', 'matches_existing_listing'));
      end;
    end loop;
  else
    update public.events e
    set status = 'active', published_at = now()
    where e.import_job_id = v_job.id and e.source_kind = 'public_source' and e.status = 'draft';
    get diagnostics v_published = row_count;
  end if;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (v_uid, 'public_directory.publish', 'import_job', v_job.id, 'success',
          jsonb_build_object('import_type', v_job.import_type, 'published', v_published,
                             'failed', jsonb_array_length(v_failed)));
  return jsonb_build_object('import_job_id', v_job.id, 'import_type', v_job.import_type,
                            'published', v_published, 'failed', v_failed);
end $$;
revoke all on function public.publish_directory_import(uuid) from public, anon;
grant execute on function public.publish_directory_import(uuid) to authenticated;

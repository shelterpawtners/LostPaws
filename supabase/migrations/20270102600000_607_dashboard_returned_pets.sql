-- #607: a pet that came back to the shelter is no longer counted as adopted.
-- As in 20270102300000, except for came_back. Reports still count each
-- completed adoption, because it did happen. Grants are unchanged.
create or replace function private.l3_dashboard_items(p_org uuid)
returns table(bucket text, shelter_pet_id uuid, pet_name text, species text, source_animal_id text,
              due_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.id, s.pet_name, s.species, s.source_animal_id, s.created_at, s.custody_status,
           s.custody_status = 'in_care' as here,
           s.report_card <> '{}'::jsonb as has_report,
           coalesce(c.facts_revision = s.facts_revision, false) as certified,
           exists (select 1 from private.shelter_pets n
                   where n.pet_id = s.pet_id and n.shelter_organization_id = s.shelter_organization_id
                     and n.id <> s.id and n.custody_started_at > s.custody_started_at) as came_back,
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
    -- A pet that came back has a newer custody row: it is counted there.
    ('adopted', t.custody_status = 'adopted' and not t.came_back)
  ) as k(bucket, matches)
  where k.matches
$$;

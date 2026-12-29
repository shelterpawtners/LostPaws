-- #607: while the pilot sends no email, administrators work adoption
-- confirmation requests by hand. Additive: one admin read and one admin command.
-- Contacts are kept in the existing append-only audit store; request statuses,
-- responder tokens and review commands are unchanged.

create index if not exists audit_events_shelter_contact
  on private.audit_events (target_id, created_at desc)
  where action = 'adoption_verification_shelter_contacted';

-- Who is waiting: the latest request for each pet that has no verified
-- adoption, plus shelter replies still waiting for an administrator.
create function public.platform_adoption_confirmations()
returns table(
  request_id uuid,
  pet_name text,
  guardian_name text,
  guardian_email text,
  shelter_name text,
  shelter_contact_name text,
  shelter_email text,
  shelter_phone text,
  shelter_website text,
  approximate_adoption_date date,
  requested_at timestamptz,
  request_status text,
  contacted_at timestamptz,
  contact_method text,
  contact_note text,
  reply_review_pending boolean,
  evidence_review_pending boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  with latest as (
    select distinct on (q.pet_id) q.*
    from public.adoption_verification_requests q
    order by q.pet_id, q.created_at desc, q.id
  )
  select q.id, p.name, nullif(btrim(g.full_name), ''), u.email::text,
         q.shelter_name, q.shelter_contact_name, q.shelter_email, q.shelter_phone,
         q.shelter_website_or_social, q.approximate_adoption_date, q.created_at,
         q.status::text,
         (c.context ->> 'contacted_at')::timestamptz, c.context ->> 'method', c.context ->> 'note',
         s.id is not null, e.id is not null
  from latest q
  join public.pets p on p.id = q.pet_id
  left join public.profiles g on g.id = q.requested_by
  left join auth.users u on u.id = q.requested_by
  left join public.shelter_confirmation_reviews s
    on s.adoption_verification_request_id = q.id and s.review_status = 'pending'
  left join public.adoption_evidence_reviews e
    on e.pet_id = q.pet_id and e.review_status = 'pending'
  left join lateral (
    select a.context from private.audit_events a
    where a.action = 'adoption_verification_shelter_contacted' and a.target_id = q.id
    order by a.created_at desc, a.id desc
    limit 1
  ) c on true
  where not p.is_demo
    and private.is_active_guardian(q.pet_id, q.requested_by, array['primary'])
    and (
      s.id is not null
      or (q.status in ('submitted', 'delivery_pending', 'sent', 'viewed',
                       'more_information_requested', 'delivery_failed', 'expired')
          and not exists (select 1 from public.pet_adoption_records r
                          where r.pet_id = q.pet_id and r.record_status = 'verified'))
    )
  order by q.created_at, q.id
  limit 200;
end $$;

comment on function public.platform_adoption_confirmations() is
  '#607: administrator list of adoption confirmation requests still waiting, oldest first. Returns no tokens and no clinical data.';

create function public.platform_record_shelter_contact(
  p_request_id uuid,
  p_method text,
  p_contacted_at timestamptz,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.adoption_verification_requests;
  v_note text := nullif(btrim(p_note), '');
begin
  perform private.cl04_require_admin();
  if p_method is null or p_method not in ('email', 'phone', 'in_person', 'website_or_social') then
    raise exception 'Choose how the shelter was contacted' using errcode = '22023';
  end if;
  if p_contacted_at is null or p_contacted_at > now() + interval '5 minutes' then
    raise exception 'Enter when the shelter was contacted, not a future time' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'Keep the note to 1000 characters' using errcode = '22023';
  end if;
  select * into v_request from public.adoption_verification_requests q where q.id = p_request_id;
  if v_request.id is null then
    raise exception 'Verification request not found' using errcode = 'P0002';
  end if;
  if v_request.status not in ('submitted', 'delivery_pending', 'sent', 'viewed',
                              'more_information_requested', 'delivery_failed', 'expired', 'confirmed') then
    raise exception 'This request is closed' using errcode = '23514';
  end if;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values ((select auth.uid()), 'adoption_verification_shelter_contacted',
          'adoption_verification_request', v_request.id, 'success',
          jsonb_strip_nulls(jsonb_build_object('method', p_method, 'contacted_at', p_contacted_at, 'note', v_note)));
end $$;

comment on function public.platform_record_shelter_contact(uuid, text, timestamptz, text) is
  '#607: an administrator records a contact made to the shelter by hand. Audit only; the request status does not change.';

revoke all on function public.platform_adoption_confirmations() from public, anon;
grant execute on function public.platform_adoption_confirmations() to authenticated;
revoke all on function public.platform_record_shelter_contact(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.platform_record_shelter_contact(uuid, text, timestamptz, text) to authenticated;

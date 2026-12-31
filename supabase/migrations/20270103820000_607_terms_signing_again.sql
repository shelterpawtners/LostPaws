-- #607, owner rule of 2026-12-30 (D-059 row 19): when the business terms change,
-- every business sees what changed and is asked to sign again, with 30 days'
-- notice. Live offers keep running, and so do changes to them. After the notice
-- a new offer needs the new signature.
--
-- This publishes no terms and changes none. The first published version needs no
-- notice, because it replaced nothing.

alter table private.business_terms_versions add column notice_ends_at timestamptz;
comment on column private.business_terms_versions.notice_ends_at is
  'Set when the version is published in place of an earlier one: at least 30 days later. Null for the first version.';

create function private.set_terms_notice() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'draft' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    if new.notice_ends_at is distinct from old.notice_ends_at then
      raise exception 'The notice of published terms cannot be changed' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status = 'published' and exists (select 1 from private.business_terms_versions t
             where t.version <> new.version and t.published_at is not null) then
    new.notice_ends_at := greatest(new.notice_ends_at, new.published_at + interval '30 days', now() + interval '30 days');
  else
    new.notice_ends_at := null;
  end if;
  return new;
end $$;
revoke all on function private.set_terms_notice() from public, anon, authenticated;
create trigger business_terms_versions_notice before insert or update on private.business_terms_versions
for each row execute function private.set_terms_notice();

-- The date from which this business has to have signed the current terms for a
-- new offer, or null when it has signed them or nothing changed.
create function private.terms_signature_due(p_organization_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select t.notice_ends_at from private.business_terms_versions t
  where t.status = 'published' and t.notice_ends_at is not null
    and not exists (select 1 from private.organization_terms_acceptances a
                    where a.organization_id = p_organization_id and a.terms_version = t.version)
$$;
revoke all on function private.terms_signature_due(uuid) from public, anon, authenticated;

-- An offer that has been live before can still be changed.
create function private.assert_terms_signed(p_offer_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.offers o where o.id = p_offer_id and o.published_at is null
               and private.terms_signature_due(o.organization_id) <= now()) then
    raise exception 'An owner of the business has to accept the new business terms before a new offer goes live'
      using errcode = '23514', hint = 'terms_signature_needed';
  end if;
end $$;
revoke all on function private.assert_terms_signed(uuid) from public, anon, authenticated;

create or replace function private.ba1_assert_offer_ready(p_version public.offer_versions) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_issues text[];
begin
  if exists (select 1 from public.offers o where o.id = p_version.offer_id and o.status = 'expired') then
    raise exception 'This offer has ended' using errcode = '23514';
  end if;
  v_issues := private.db1a_offer_issues(p_version.id);
  -- D6: the one issue with its own message, so the business knows what to choose.
  if 'end_choice_missing' = any (v_issues) then
    raise exception 'Choose an end date or No expiration before publishing' using errcode = '23514',
      hint = 'end_choice_missing', detail = array_to_string(v_issues, ',');
  end if;
  if cardinality(v_issues) > 0 then
    raise exception 'The offer is not ready to publish' using errcode = '23514', detail = array_to_string(v_issues, ',');
  end if;
  if exists (select 1 from public.offer_locations ol
             where ol.offer_version_id = p_version.id and ol.applicability <> 'online')
     and not exists (select 1 from public.offers o
                     join public.organization_locations l on l.organization_id = o.organization_id
                     where o.id = p_version.offer_id and private.sa1_is_shop_address(l)) then
    raise exception 'Add the shop address before publishing an in-store offer' using errcode = '23514',
      hint = 'shop_address_missing';
  end if;
  perform private.assert_terms_signed(p_version.offer_id);
  perform private.assert_pledge_ready(p_version.offer_id, p_version.starts_at);
end $$;
revoke all on function private.ba1_assert_offer_ready(public.offer_versions) from public, anon, authenticated;

-- BA-1's read, plus the version this business signed and the notice.
drop function public.business_terms_status(uuid);
create function public.business_terms_status(p_organization_id uuid)
returns table(organization_status text, terms_version text, terms_title text, terms_body text, terms_published boolean,
              can_accept boolean, accepted_version text, accepted_at timestamptz,
              accepted_body text, signature_due_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_org public.organizations;
begin
  if v_uid is null or not private.can_manage_org(p_organization_id, array['owner','administrator','publisher','member']) then
    raise exception 'Organization not found or not authorized' using errcode = '42501';
  end if;
  select o.* into v_org from public.organizations o where o.id = p_organization_id;
  if v_org.id is null or not private.ba1_is_business(v_org) then
    return;
  end if;
  return query
  select v_org.status::text, t.version, t.title, t.body, coalesce(t.status = 'published', false),
         coalesce(t.status = 'published', false) and v_org.status in ('draft', 'submitted', 'active')
           and a.terms_version is distinct from t.version
           and exists (select 1 from public.organization_memberships m where m.organization_id = v_org.id
                         and m.user_id = v_uid and m.role = 'owner' and m.status = 'active'),
         a.terms_version, a.accepted_at,
         (select s.body from private.business_terms_versions s where s.version = a.terms_version),
         private.terms_signature_due(v_org.id)
  from (select 1) one
  left join lateral (select b.* from private.business_terms_versions b where b.status in ('published', 'draft')
                     order by (b.status = 'published') desc, b.created_at desc, b.version desc limit 1) t on true
  left join lateral (select x.terms_version, x.accepted_at from private.organization_terms_acceptances x
                     where x.organization_id = v_org.id order by x.accepted_at desc, x.id limit 1) a on true;
end $$;
revoke all on function public.business_terms_status(uuid) from public, anon;
grant execute on function public.business_terms_status(uuid) to authenticated;

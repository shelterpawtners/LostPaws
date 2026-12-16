-- #252 audit P1 gaps (comment 7766981020): review paths for two request queues
-- that were write-only in the app.
--
-- 1. Organization access requests. Onboarding writes `organization_access_requests`
--    and tells the Pawtner "The organization can review it", but managers had a
--    read policy only. Adds:
--      * organization_access_request_queue(): pending requests the caller may
--        decide, with organization and requester names (email for platform
--        admins only).
--      * decide_organization_access_request(id, decision, role, reason):
--        approve or decline one pending request. Membership requests: an
--        organization owner/administrator or a platform admin. Ownership claims:
--        platform admins only (onboarding says "submitted for platform review").
--        Approving creates or reactivates the membership. The request row is
--        stamped reviewed_by/reviewed_at, the existing update trigger audits the
--        status change, and the membership grant gets its own audit event.
--        A request that is no longer pending is refused (no double approval).
-- 2. Store requests. `create_store_request` saved rows nothing read. Adds:
--      * status 'declined' (with declined_at) next to the existing
--        new/contacted/fulfilled/closed (closed stays the requester cancel, CB4).
--      * set_store_request_status(id, status): platform admins only; forward
--        moves new -> contacted -> fulfilled|declined (new may skip straight to
--        fulfilled or declined). Terminal rows are refused.
--      * an audit trigger on every status change (who, when, from, to), which
--        also covers the requester cancel and any direct admin update.

-- 1a. Queue -----------------------------------------------------------------
create or replace function public.organization_access_request_queue()
returns table(
  id uuid,
  organization_id uuid,
  organization_name text,
  request_type text,
  requester_name text,
  requester_email text,
  reason text,
  created_at timestamptz
)
language sql stable security definer set search_path='' as $$
  select r.id, r.organization_id, o.public_name, r.request_type,
    coalesce(nullif(trim(p.full_name),''),'Name not provided'),
    case when private.is_platform_admin() then u.email::text end,
    r.reason, r.created_at
  from public.organization_access_requests r
  join public.organizations o on o.id=r.organization_id
  left join public.profiles p on p.id=r.requester_id
  left join auth.users u on u.id=r.requester_id
  where r.status='pending'
    and (select auth.uid()) is not null
    and (
      private.is_platform_admin()
      or (r.request_type='membership'
          and r.requester_id<>(select auth.uid())
          and private.can_manage_org(r.organization_id,array['owner','administrator']))
    )
  order by r.created_at desc, r.id
  limit 200
$$;
revoke all on function public.organization_access_request_queue() from public, anon;
grant execute on function public.organization_access_request_queue() to authenticated;

-- 1b. Decision --------------------------------------------------------------
create or replace function public.decide_organization_access_request(
  p_request_id uuid,
  p_decision text,
  p_role text default 'member',
  p_reason text default null
) returns table(status text, membership_role text)
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  req public.organization_access_requests;
  is_admin boolean := private.is_platform_admin();
  grant_role text;
  existing public.organization_memberships;
  rank_of constant jsonb := '{"member":1,"publisher":2,"administrator":3,"owner":4}';
begin
  if actor is null then
    raise exception 'Sign in to review access requests.' using errcode='42501';
  end if;
  if p_decision not in ('approve','decline') then
    raise exception 'Choose approve or decline.' using errcode='22023';
  end if;

  select * into req from public.organization_access_requests r
  where r.id=p_request_id for update;
  if not found then
    raise exception 'You cannot review this request.' using errcode='42501';
  end if;
  if not (
    is_admin
    or (req.request_type='membership'
        and private.can_manage_org(req.organization_id,array['owner','administrator']))
  ) then
    raise exception 'You cannot review this request.' using errcode='42501';
  end if;
  if req.requester_id=actor and not is_admin then
    raise exception 'You cannot review your own request.' using errcode='42501';
  end if;
  if req.status<>'pending' then
    raise exception 'This request was already %.', req.status using errcode='P0001';
  end if;

  if p_decision='approve' then
    if req.request_type='ownership_claim' then
      grant_role := 'owner';
    elsif coalesce(p_role,'member') in ('member','publisher','administrator') then
      grant_role := coalesce(p_role,'member');
    else
      raise exception 'Choose member, publisher or administrator.' using errcode='22023';
    end if;

    select * into existing from public.organization_memberships m
    where m.organization_id=req.organization_id and m.user_id=req.requester_id for update;
    if not found then
      insert into public.organization_memberships(organization_id,user_id,role,status)
      values (req.organization_id,req.requester_id,grant_role,'active');
    elsif existing.status='active' and (rank_of->>existing.role)::int>=(rank_of->>grant_role)::int then
      -- Already a member with this role or a higher one: keep it.
      grant_role := existing.role;
    else
      update public.organization_memberships m set role=grant_role, status='active'
      where m.organization_id=req.organization_id and m.user_id=req.requester_id;
    end if;

    insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
    values (actor,'organization_access_request.membership_granted','organization_memberships',
      req.organization_id,'success',
      jsonb_build_object('request_id',req.id,'user_id',req.requester_id,'role',grant_role,
        'previous_status',existing.status,'previous_role',existing.role,'request_type',req.request_type));
  end if;

  update public.organization_access_requests r
  set status=case when p_decision='approve' then 'approved' else 'declined' end,
      reviewed_by=actor,
      reviewed_at=now(),
      resolution_reason=nullif(trim(p_reason),'')
  where r.id=req.id;

  return query select case when p_decision='approve' then 'approved' else 'declined' end,
    case when p_decision='approve' then grant_role end;
end $$;
revoke all on function public.decide_organization_access_request(uuid,text,text,text) from public, anon;
grant execute on function public.decide_organization_access_request(uuid,text,text,text) to authenticated;

-- 2a. Declined status --------------------------------------------------------
alter table public.store_requests add column declined_at timestamptz;
alter table public.store_requests drop constraint store_requests_status_check;
alter table public.store_requests add constraint store_requests_status_check
  check (status in ('new','contacted','fulfilled','declined','closed'));

-- 2b. Audit every status change ---------------------------------------------
create or replace function private.audit_store_request_status()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into private.audit_events(actor_id,action,target_type,target_id,outcome,context)
  values ((select auth.uid()),'store_request.status','store_requests',new.id,new.status,
    jsonb_build_object('from',old.status,'to',new.status,
      'cancelled_by_requester',new.cancelled_by_requester_at is not null));
  return new;
end $$;
revoke all on function private.audit_store_request_status() from public, anon, authenticated;
create trigger store_requests_status_audit
after update of status on public.store_requests
for each row when (old.status is distinct from new.status)
execute function private.audit_store_request_status();

-- 2c. Status update ------------------------------------------------------------
create or replace function public.set_store_request_status(p_request_id uuid, p_status text)
returns public.store_requests
language plpgsql security definer set search_path='' as $$
declare req public.store_requests; result public.store_requests;
begin
  if (select auth.uid()) is null or not private.is_platform_admin() then
    raise exception 'Only platform administrators can update store requests.' using errcode='42501';
  end if;
  if p_status not in ('contacted','fulfilled','declined') then
    raise exception 'Choose contacted, fulfilled or declined.' using errcode='22023';
  end if;
  select * into req from public.store_requests r where r.id=p_request_id for update;
  if not found then
    raise exception 'Store request not found.' using errcode='P0002';
  end if;
  if not (req.status='new' or (req.status='contacted' and p_status in ('fulfilled','declined'))) then
    raise exception 'A % request cannot move to %.', req.status, p_status using errcode='P0001';
  end if;
  update public.store_requests r
  set status=p_status,
      contacted_at=case when p_status='contacted' then now() else r.contacted_at end,
      fulfilled_at=case when p_status='fulfilled' then now() else r.fulfilled_at end,
      declined_at=case when p_status='declined' then now() else r.declined_at end
  where r.id=req.id
  returning * into result;
  return result;
end $$;
revoke all on function public.set_store_request_status(uuid,text) from public, anon;
grant execute on function public.set_store_request_status(uuid,text) to authenticated;

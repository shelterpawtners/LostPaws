-- CB4 (#442, gap from #252): a signed-in requester can see their own Store
-- requests and cancel one that nobody has acted on yet.
--
-- Before: only platform admins could read or update `store_requests`, so a
-- requester could not see or withdraw a pending request.
-- After:
--   * store_requests_requester_read: a signed-in requester reads rows whose
--     requester_id is theirs. Anonymous requests (requester_id null) stay
--     admin-only; there is no way to prove who sent them.
--   * cancel_store_request(id): the requester moves a `new` request to
--     `closed`, stamping closed_at and cancelled_by_requester_at so the admin
--     queue can tell a requester cancel from an admin close. Requests already
--     contacted, fulfilled or closed are refused. Repeating a cancel is a
--     no-op. Requesters still cannot update rows directly, and nobody can
--     delete.

alter table public.store_requests add column cancelled_by_requester_at timestamptz;
alter table public.store_requests add constraint store_requests_requester_cancel_closed
  check (cancelled_by_requester_at is null or status = 'closed');

create policy store_requests_requester_read on public.store_requests for select to authenticated
  using (requester_id is not null and requester_id = (select auth.uid()));

create function public.cancel_store_request(p_request_id uuid)
returns table(status text, closed_at timestamptz, changed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_req public.store_requests;
begin
  if v_user is null then
    raise exception 'Sign in to cancel a request' using errcode = '42501';
  end if;
  select * into v_req from public.store_requests r where r.id = p_request_id for update;
  if v_req.id is null or v_req.requester_id is distinct from v_user then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.cancelled_by_requester_at is not null then
    return query select v_req.status, v_req.closed_at, false;
    return;
  end if;
  if v_req.status <> 'new' then
    raise exception 'This request is already being handled' using errcode = '55000';
  end if;
  update public.store_requests r
  set status = 'closed', closed_at = now(), cancelled_by_requester_at = now()
  where r.id = v_req.id
  returning r.status, r.closed_at into status, closed_at;
  changed := true;
  return next;
end $$;
revoke all on function public.cancel_store_request(uuid) from public, anon;
grant execute on function public.cancel_store_request(uuid) to authenticated;

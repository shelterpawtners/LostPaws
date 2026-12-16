-- #252 P3 (two anonymous-surface fixes from the data-integrity audit).
--
-- 1. Public event reads no longer expose created_by. anon held a table-wide
--    SELECT on public.events, so the creator's user id was readable by anyone.
--    anon now gets a column grant for every column except created_by.
--    Signed-in reads are unchanged ("my events" filters on created_by).
--    A column added to events later is not readable by anon until it is
--    granted here on purpose (fail closed).
--
-- 2. create_store_request gets a simple rate limit. It is callable without
--    signing in and nothing limited it. Per requester email: 3 an hour and
--    10 a day. Without a sign-in: 30 an hour across all emails. Refusals use
--    errcode 23514 with hint 'rate_limited', like the claim PIN limits.

-- 1. Events --------------------------------------------------------------
revoke select on public.events from anon;
do $$
declare v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'events' and column_name <> 'created_by';
  execute format('grant select (%s) on public.events to anon', v_cols);
end $$;

-- 2. Store requests ------------------------------------------------------
create index if not exists store_requests_email_created_idx
  on public.store_requests(requester_email, created_at desc);
create index if not exists store_requests_anon_created_idx
  on public.store_requests(created_at desc) where requester_id is null;

create or replace function public.create_store_request(
  p_product_id uuid,
  p_requester_name text,
  p_requester_email text,
  p_requester_phone text default null,
  p_requested_size text default null,
  p_quantity integer default 1,
  p_notes text default null
) returns public.store_requests
language plpgsql security definer set search_path='' as $$
declare
  product public.store_products;
  result public.store_requests;
  v_email text := lower(trim(p_requester_email));
  v_hour integer;
  v_day integer;
begin
  select count(*) filter (where r.created_at > now() - interval '1 hour'), count(*)
    into v_hour, v_day
  from public.store_requests r
  where r.requester_email = v_email and r.created_at > now() - interval '24 hours';
  if v_hour >= 3 or v_day >= 10 then
    raise exception 'Too many requests from this email. Try again later.'
      using errcode = '23514', hint = 'rate_limited';
  end if;
  if auth.uid() is null and (
    select count(*) from public.store_requests r
    where r.requester_id is null and r.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'The Store is getting a lot of requests. Try again in an hour.'
      using errcode = '23514', hint = 'rate_limited';
  end if;

  select * into product
    from public.store_products
    where id = p_product_id
      and status = 'active'
      and availability = 'in_stock';
  if not found then
    raise exception 'This item is not available for requests.' using errcode='P0001';
  end if;
  insert into public.store_requests(product_id,product_slug_snapshot,unit_price_minor,currency,requester_name,requester_email,requester_phone,requested_size,quantity,notes,requester_id)
  values (product.id,product.slug,product.price_minor,product.currency,trim(p_requester_name),v_email,nullif(trim(p_requester_phone),''),nullif(trim(p_requested_size),''),p_quantity,nullif(trim(p_notes),''),auth.uid())
  returning * into result;
  return result;
end $$;
revoke all on function public.create_store_request(uuid,text,text,text,text,integer,text) from public;
grant execute on function public.create_store_request(uuid,text,text,text,text,integer,text) to anon, authenticated;

-- #607: first-party Store orders for a card checkout in the processor's TEST
-- mode only. Owner approval to build recorded on #607. Nothing here is live.
--
--   * Prices come from public.store_products on the server, never the browser.
--   * Only the checkout and webhook functions (service role) create or pay an
--     order. Members read their own; platform admins read all.
--   * is_test cannot be false, so taking real money needs a new migration.

create table public.store_orders (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'expired', 'refunded')),
  is_test boolean not null default true check (is_test),
  buyer_id uuid references public.profiles on delete set null,
  buyer_email text,
  shipping jsonb,
  currency text not null default 'USD' check (currency = 'USD'),
  items_minor integer not null check (items_minor > 0),
  shipping_minor integer not null default 0 check (shipping_minor >= 0),
  total_minor integer not null check (total_minor = items_minor + shipping_minor),
  refunded_minor integer not null default 0 check (refunded_minor >= 0),
  provider_session_id text unique,
  provider_payment_id text unique,
  paid_at timestamptz,
  fulfilled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index store_orders_status_created_idx on public.store_orders (status, created_at desc);
create index store_orders_buyer_idx on public.store_orders (buyer_id);
create trigger store_orders_touch before update on public.store_orders
  for each row execute function private.touch();

create table public.store_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders on delete cascade,
  product_id uuid not null references public.store_products on delete restrict,
  name_snapshot text not null,
  unit_price_minor integer not null check (unit_price_minor > 0),
  quantity integer not null check (quantity between 1 and 20),
  size text check (size is null or char_length(size) <= 80)
);
create index store_order_lines_order_idx on public.store_order_lines (order_id);
create index store_order_lines_product_idx on public.store_order_lines (product_id);

alter table public.store_orders enable row level security;
alter table public.store_order_lines enable row level security;

create policy store_orders_read on public.store_orders for select to authenticated
  using (buyer_id = (select auth.uid()) or private.is_platform_admin());
create policy store_order_lines_read on public.store_order_lines for select to authenticated
  using (exists (select 1 from public.store_orders o where o.id = order_id));

revoke all on public.store_orders, public.store_order_lines from anon, authenticated;
grant select on public.store_orders, public.store_order_lines to authenticated;
grant select on public.store_orders, public.store_order_lines to service_role;

-- p_items: [{"product_id": uuid, "quantity": 1..20, "size": text?}]
create function public.create_store_order(
  p_items jsonb,
  p_buyer uuid default null,
  p_shipping_minor integer default 0
) returns public.store_orders
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  product public.store_products;
  result public.store_orders;
  subtotal integer := 0;
  qty integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'A cart holds 1 to 20 lines.' using errcode = 'P0001';
  end if;
  for item in select * from jsonb_array_elements(p_items) loop
    qty := (item->>'quantity')::integer;
    if qty is null or qty not between 1 and 20 then
      raise exception 'Quantity must be 1 to 20.' using errcode = 'P0001';
    end if;
    select * into product from public.store_products
      where id = (item->>'product_id')::uuid
        and status = 'active' and availability = 'in_stock'
        and currency = 'USD' and price_minor > 0;
    if not found then
      raise exception 'An item in your cart is no longer available.' using errcode = 'P0001';
    end if;
    subtotal := subtotal + product.price_minor * qty;
  end loop;

  insert into public.store_orders (buyer_id, items_minor, shipping_minor, total_minor)
  values (p_buyer, subtotal, p_shipping_minor, subtotal + p_shipping_minor)
  returning * into result;

  insert into public.store_order_lines (order_id, product_id, name_snapshot, unit_price_minor, quantity, size)
  select result.id, p.id, p.name, p.price_minor, (i->>'quantity')::integer, nullif(btrim(i->>'size'), '')
  from jsonb_array_elements(p_items) i
  join public.store_products p on p.id = (i->>'product_id')::uuid;
  return result;
end $$;

create function public.attach_store_session(p_order uuid, p_session text)
returns void language sql security definer set search_path = '' as $$
  update public.store_orders set provider_session_id = p_session
  where id = p_order and status = 'pending' and provider_session_id is null;
$$;

-- Safe to repeat: the processor may deliver the same event more than once.
create function public.record_store_payment(
  p_order uuid, p_session text, p_payment text, p_amount integer,
  p_email text, p_shipping jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare o public.store_orders;
begin
  select * into o from public.store_orders where id = p_order for update;
  if not found or o.provider_session_id is distinct from p_session then
    raise exception 'Unknown store order.' using errcode = 'P0002';
  end if;
  if o.status in ('paid', 'refunded') then return; end if;
  if p_amount is distinct from o.total_minor then
    raise exception 'Paid amount does not match the order.' using errcode = 'P0001';
  end if;
  update public.store_orders set status = 'paid', paid_at = now(),
    provider_payment_id = p_payment, buyer_email = p_email, shipping = p_shipping
  where id = o.id;
end $$;

create function public.expire_store_order(p_session text)
returns void language sql security definer set search_path = '' as $$
  update public.store_orders set status = 'expired'
  where provider_session_id = p_session and status = 'pending';
$$;

-- p_refunded is the processor's running total for the payment. An unknown
-- payment raises, so the processor retries a refund that beat its payment.
create function public.record_store_refund(p_payment text, p_refunded integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.store_orders set
    refunded_minor = greatest(refunded_minor, p_refunded),
    status = case when greatest(refunded_minor, p_refunded) >= total_minor then 'refunded' else status end
  where provider_payment_id = p_payment;
  if not found then
    raise exception 'Unknown store payment.' using errcode = 'P0002';
  end if;
end $$;

create function public.mark_store_order_fulfilled(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Only an administrator can do this.' using errcode = '42501';
  end if;
  update public.store_orders set fulfilled_at = coalesce(fulfilled_at, now())
  where id = p_order and status = 'paid';
  if not found then
    raise exception 'Only a paid order can be marked sent.' using errcode = 'P0001';
  end if;
  insert into private.audit_events (actor_id, action, target_type, target_id, outcome)
  values (auth.uid(), 'store_order.fulfilled', 'store_order', p_order, 'success');
end $$;

revoke all on function public.create_store_order(jsonb, uuid, integer) from public, anon, authenticated;
revoke all on function public.attach_store_session(uuid, text) from public, anon, authenticated;
revoke all on function public.record_store_payment(uuid, text, text, integer, text, jsonb) from public, anon, authenticated;
revoke all on function public.expire_store_order(text) from public, anon, authenticated;
revoke all on function public.record_store_refund(text, integer) from public, anon, authenticated;
revoke all on function public.mark_store_order_fulfilled(uuid) from public, anon;
grant execute on function public.create_store_order(jsonb, uuid, integer) to service_role;
grant execute on function public.attach_store_session(uuid, text) to service_role;
grant execute on function public.record_store_payment(uuid, text, text, integer, text, jsonb) to service_role;
grant execute on function public.expire_store_order(text) to service_role;
grant execute on function public.record_store_refund(text, integer) to service_role;
grant execute on function public.mark_store_order_fulfilled(uuid) to authenticated;

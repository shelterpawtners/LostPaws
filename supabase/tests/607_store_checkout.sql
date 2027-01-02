begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into public.store_products(id,slug,name,short_description,price_minor,category,brand,availability,status)
values
  ('50000000-0000-0000-0000-00000000c001','qa-cart-sticker','QA Cart Sticker','QA',500,'stickers','LostPaws','in_stock','active'),
  ('50000000-0000-0000-0000-00000000c002','qa-cart-soon','QA Cart Soon','QA',900,'merch','LostPaws','coming_soon','active');

select ok(not has_function_privilege('anon','public.create_store_order(jsonb,uuid,integer)','execute'),'visitors cannot create an order directly');
select ok(not has_function_privilege('authenticated','public.record_store_payment(uuid,text,text,integer,text,jsonb)','execute'),'members cannot record a payment');
select ok(not has_table_privilege('authenticated','public.store_orders','insert, update, delete'),'members cannot write orders');
select ok(not has_table_privilege('anon','public.store_orders','select'),'visitors cannot read orders');

create temp table made on commit drop as
  select * from public.create_store_order(
    '[{"product_id":"50000000-0000-0000-0000-00000000c001","quantity":2}]'::jsonb, null, 100);
select is((select total_minor from made), 1100, 'the server prices the order');
select throws_ok(
  $$select public.create_store_order('[{"product_id":"50000000-0000-0000-0000-00000000c002","quantity":1}]'::jsonb)$$,
  'P0001','An item in your cart is no longer available.','a coming-soon item cannot be bought');
select throws_ok(
  $$insert into public.store_orders(is_test,items_minor,total_minor) values (false,1,1)$$,
  '23514',null,'a live order cannot be stored');

select public.attach_store_session((select id from made),'cs_qa');
select throws_ok(
  format($$select public.record_store_payment(%L,'cs_qa','pi_qa',1,null,null)$$,(select id from made)),
  'P0001','Paid amount does not match the order.','a short payment is refused');
select lives_ok(
  format($$select public.record_store_payment(%L,'cs_qa','pi_qa',1100,'buyer@example.invalid',null)$$,(select id from made)),
  'the matching payment is recorded');
select lives_ok(
  format($$select public.record_store_payment(%L,'cs_qa','pi_qa',1100,'buyer@example.invalid',null)$$,(select id from made)),
  'the same payment event can arrive again');
select public.record_store_refund('pi_qa',1100);
select is((select status from public.store_orders where id=(select id from made)),'refunded','a full refund marks the order');
select throws_ok($$select public.record_store_refund('pi_unknown',1)$$,'P0002',null,'an early refund is retried');

select public.record_store_refund('pi_qa',0);
create temp table sent on commit drop as
  select * from public.create_store_order('[{"product_id":"50000000-0000-0000-0000-00000000c001","quantity":1}]'::jsonb);
select public.attach_store_session((select id from sent),'cs_sent');
select public.record_store_payment((select id from sent),'cs_sent','pi_sent',500,'buyer@example.invalid',null);
grant select on sent to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',true);
select throws_ok(
  format($$select public.mark_store_order_fulfilled(%L)$$,(select id from sent)),
  '42501','Only an administrator can do this.','a member cannot mark an order sent');
select is((select count(*)::int from public.store_orders),0,'a member sees no one else''s order');

select set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000005',true);
select lives_ok(
  format($$select public.mark_store_order_fulfilled(%L)$$,(select id from sent)),
  'an administrator marks a paid order sent');

select * from finish();
rollback;

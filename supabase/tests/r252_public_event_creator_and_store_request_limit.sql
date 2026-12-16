-- #252 P3: anon cannot read events.created_by; create_store_request is rate
-- limited. Synthetic data only; rolled back. Actor: 10..01 a Guardian.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Events
select ok(not has_column_privilege('anon', 'public.events', 'created_by', 'select'),
  'anon cannot read events.created_by');
select ok(has_column_privilege('anon', 'public.events', 'title', 'select')
          and has_column_privilege('anon', 'public.events', 'organization_id', 'select')
          and has_column_privilege('anon', 'public.events', 'starts_at', 'select'),
  'anon still reads the public event columns');
select ok(has_column_privilege('authenticated', 'public.events', 'created_by', 'select'),
  'signed-in reads keep created_by for "my events"');
set local role anon;
select throws_ok($$select created_by from public.events limit 1$$, '42501', null,
  'an anonymous query for created_by is refused');
select lives_ok($$select id, title, starts_at from public.events limit 1$$,
  'an anonymous query for public columns still works');
reset role;

-- Store request limit
insert into public.store_products(id,slug,name,short_description,price_minor,category,brand,availability,status)
values ('50000000-0000-0000-0000-000000000252','r252-limit-product','R252 Limit Product','Rate limit fixture.',500,'stickers','LostPaws','in_stock','active');

set local role anon;
select lives_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','Pat','Limit@R252.example')$$,
  'first anonymous request');
select lives_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','Pat','limit@r252.example')$$,
  'second request from the same email');
select lives_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','Pat',' limit@r252.example ')$$,
  'third request from the same email');
select throws_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','Pat','LIMIT@r252.example')$$,
  '23514', 'Too many requests from this email. Try again later.',
  'a fourth request from the same email within the hour is refused, whatever the case or spacing');
select lives_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','Sam','other@r252.example')$$,
  'another email is not affected');
reset role;

-- Global anonymous cap: 30 an hour across emails.
insert into public.store_requests(product_id,product_slug_snapshot,unit_price_minor,currency,requester_name,requester_email,quantity)
select '50000000-0000-0000-0000-000000000252','r252-limit-product',500,'USD','Bulk','bulk' || g || '@r252.example',1
from generate_series(1, 30) g;
set local role anon;
select throws_ok($$select public.create_store_request('50000000-0000-0000-0000-000000000252','New','fresh@r252.example')$$,
  '23514', 'The Store is getting a lot of requests. Try again in an hour.',
  'anonymous requests stop at the hourly cap');
reset role;

select * from finish();
rollback;
